"""Snapshot public repositories and content evidence using the GitHub CLI."""
from argparse import ArgumentParser
from base64 import b64decode
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from fnmatch import fnmatchcase
from hashlib import sha256
from json import JSONDecodeError, JSONDecoder, dumps, loads
from pathlib import Path
import re
from subprocess import run
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'src/data/code-catalogue.json'
PUBLIC_ORGANIZATIONS = ROOT / 'src/data/code-organizations.json'
LANGUAGE_EXCLUSIONS = ROOT / 'src/data/code-language-exclusions.json'
EVIDENCE_FIELDS = ('languages', 'sources', 'subjects', 'references')
REPOSITORY_URL = re.compile(r'https://github\.com/([\w.-]+/[\w.-]+)', re.I)
TOPICS = {
    'AT Protocol': r'\bat\s*proto(?:col)?\b|\bbluesky\b',
    'Schema migration': r'\bschema migrations?\b|\bbidirectional (?:data )?transformations?\b|\bschema lenses?\b',
    'Semantic annotation': r'\bsemantic annotation\b|\bsemantic proto[- ]roles?\b|\bannotation ontolog(?:y|ies)\b|\bdecompositional semantics\b',
    'Annotation tools': r'\bannotation (?:tool|interface|platform|workflow)s?\b|\b(?:text|video|corpus) annotation\b|\blabel(?:ing|ling) interface\b',
    'Linguistic experiments': r'\b(?:linguistic|behavioral|psycholinguistic) experiments?\b|\bjudg(?:e)?ment (?:experiments?|data collection)\b|\bjatos\b',
    'Event semantics': r'\bevent (?:semantics|structure)\b|\btelicity\b|\bdurativity\b|\bmereolog(?:y|ical)\b',
    'Event extraction': r'\bevent extraction\b|\bevent coreference\b|\bevent argument (?:structure|extraction)\b|\bevent-keyed\b',
    'Logical forms': r'\blogical forms?\b|\blogical-form induction\b|\bsemantic parsing\b',
    'Probabilistic programming': r'\bprobabilistic programming\b|\b(?:Pyro|NumPyro|PyMC)\b|\b(?:cmdstan|Stan code)\b',
    'Bayesian inference': r'\bbayesian (?:inference|model(?:ing|ling|s))\b|\bmarkov chain monte carlo\b|\bMCMC\b',
    'Finite-state methods': r'\bfinite[- ]state (?:transducers?|automata)\b|\bWFST\b',
    'Research publishing': r'\beprints?\b|\bscholarly (?:publishing|communication)\b|\bdata publication\b|\bresearch repositor(?:y|ies)\b',
    'Lexical semantics': r'\blexical semantics\b|\battitude predicates?\b|\bverb meaning\b|\bclausal complements?\b',
    'Sequence modeling': r'\bsequence model(?:ing|ling)\b|\bspectral transformers?\b|\bstate[- ]space models?\b',
    'Syntax and parsing': r'\bsyntactic parsing\b|\bdependency (?:parsing|trees?)\b|\buniversal dependencies\b',
    'Data validation': r'\b(?:schema|data) validation\b|\bjson schema\b|\bjson-schema\b',
}
MANIFESTS = {
    'Rust': 'Cargo.toml',
    'Python': 'pyproject.toml',
    'JavaScript': 'package.json',
    'TypeScript': 'package.json',
}


def github(endpoint, *, query=None, paginated=False, missing=False):
    command = ['gh', 'api', endpoint]
    if paginated:
        command.append('--paginate')
    if query:
        command.extend(['--jq', query])
    result = run(command, text=True, capture_output=True, timeout=40)
    if result.returncode:
        if missing and ('HTTP 404' in result.stderr or 'HTTP 409' in result.stderr):
            return None
        raise RuntimeError(f'GitHub request failed for {endpoint}')
    try:
        if paginated:
            pages = []
            remaining = result.stdout.strip()
            decoder = JSONDecoder()
            while remaining:
                page, offset = decoder.raw_decode(remaining)
                pages.append(page)
                remaining = remaining[offset:].lstrip()
            return pages
        return loads(result.stdout)
    except JSONDecodeError as error:
        raise RuntimeError(f'Invalid response for {endpoint}') from error


def public_repositories(endpoint):
    return [
        {
            'id': repo['full_name'], 'url': repo['html_url'], 'description': repo['description'],
            'language': repo['language'], 'topics': repo['topics'], 'fork': repo['fork'],
            'archived': repo['archived'], 'license': (repo['license'] or {}).get('spdx_id'),
            'homepage': repo['homepage'], 'updated': repo['pushed_at'], 'size': repo['size'],
            'defaultBranch': repo['default_branch'],
        }
        for page in github(endpoint, paginated=True)
        for repo in page
        if repo['visibility'] == 'public' and repo['private'] is False
    ]


def document(repo, endpoint):
    data = github(
        f'repos/{repo["id"]}/{endpoint}',
        query='{file: .path, url: .html_url, data: .content}',
        missing=True,
    )
    if not data or not data['data']:
        return None
    return {'file': data['file'], 'url': data['url'], 'text': b64decode(data['data']).decode('utf-8', errors='replace')[:65000]}


def evidence(repo, repository_ids):
    if not repo['size']:
        return {**repo, 'languages': {}, 'sources': [], 'subjects': [], 'references': []}
    readme = document(repo, 'readme')
    filename = MANIFESTS.get(repo['language'])
    manifest = document(repo, 'contents/' + filename) if filename and not repo['fork'] else None
    sources = [source for source in [readme, manifest] if source]
    subjects = []
    references = {}
    for source in sources:
        for match in REPOSITORY_URL.finditer(source['text']):
            target = repository_ids.get(match[1].rstrip('.').lower())
            if target and target != repo['id']:
                references.setdefault(target, source['url'])
        for topic, pattern in TOPICS.items():
            match = re.search(pattern, source['text'], re.I)
            if match and not any(item['label'] == topic for item in subjects):
                subjects.append({'label': topic, 'term': match[0], 'url': source['url']})
    languages = github(f'repos/{repo["id"]}/languages') if repo['language'] else {}
    return {
        **repo,
        'languages': dict(sorted(languages.items())),
        'sources': [{'file': item['file'], 'url': item['url']} for item in sources],
        'subjects': subjects,
        'references': sorted(
            [{'repo': target, 'url': url} for target, url in references.items()],
            key=lambda item: item['repo'].lower(),
        ),
    }


def exclusions_digest(rules):
    return sha256(dumps(rules, sort_keys=True).encode()).hexdigest()


def source_languages(repo, rules):
    branch = quote(repo['defaultBranch'], safe='')
    tree = github(f'repos/{repo["id"]}/git/trees/{branch}?recursive=1')
    if tree['truncated']:
        raise RuntimeError(f'Cannot audit a truncated file tree for {repo["id"]}')
    excluded = []
    retained = []
    for item in tree['tree']:
        if item['type'] != 'blob' or item['mode'] == '120000':
            continue
        files = excluded if any(fnmatchcase(item['path'], pattern) for pattern in rules['exclude']) else retained
        files.append(item)
    totals = dict(repo['languages'])
    for language, patterns in rules['pathsByLanguage'].items():
        reported = totals.get(language, 0)
        excluded_bytes = sum(item['size'] for item in excluded if any(fnmatchcase(item['path'], pattern) for pattern in patterns))
        if not reported or not excluded_bytes:
            continue
        retained_bytes = sum(item['size'] for item in retained if any(fnmatchcase(item['path'], pattern) for pattern in patterns))
        # Bound the correction by eligible source and by the bytes in audited artifacts.
        # GitHub may already exclude some of these files from its cached language totals.
        totals[language] = min(reported, max(retained_bytes, reported - excluded_bytes))
    return {
        **repo,
        'sourceLanguages': {name: size for name, size in totals.items() if size > 0},
        'languageAudit': {'tree': tree['sha'], 'rules': exclusions_digest(rules)},
    }


def check_snapshot(snapshot, exclusions):
    repositories = snapshot['repositories']
    if not isinstance(repositories, list) or not repositories:
        raise ValueError('The code catalogue needs a nonempty repository inventory.')
    ids = set()
    for repo in repositories:
        identifier = repo['id']
        if not re.fullmatch(r'[\w.-]+/[\w.-]+', identifier) or identifier.lower() in ids:
            raise ValueError(f'Invalid or duplicate repository ID: {identifier}')
        ids.add(identifier.lower())
        if repo['url'].lower() != 'https://github.com/' + identifier.lower():
            raise ValueError(f'Unexpected GitHub URL for {identifier}')
        if not isinstance(repo['languages'], dict) or any(
            type(size) is not int or size < 0 for size in repo['languages'].values()
        ):
            raise ValueError(f'Invalid language totals for {identifier}')
        if rules := exclusions.get(identifier.lower()):
            audit = repo.get('languageAudit', {})
            source = repo.get('sourceLanguages')
            if (
                audit.get('rules') != exclusions_digest(rules)
                or not re.fullmatch(r'[0-9a-f]{40}', audit.get('tree', ''))
                or not isinstance(source, dict)
                or any(type(size) is not int or not 0 < size <= repo['languages'].get(name, 0) for name, size in source.items())
            ):
                raise ValueError(f'Invalid or stale language audit for {identifier}')
        if any(not isinstance(repo[field], list) for field in ('sources', 'subjects', 'references')):
            raise ValueError(f'Invalid evidence for {identifier}')
    print(f'Validated {len(ids)} repository records.')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--account', default='aaronstevenwhite')
    parser.add_argument('--ci', action='store_true', help='Use only public inventory sources.')
    parser.add_argument('--check', action='store_true', help='Validate the checked-in snapshot without network requests.')
    args = parser.parse_args()
    previous = loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
    exclusions = loads(LANGUAGE_EXCLUSIONS.read_text())
    if args.check:
        check_snapshot(previous, exclusions)
        return
    if args.ci:
        memberships = github(f'users/{args.account}/orgs?per_page=100', paginated=True)
        known = loads(PUBLIC_ORGANIZATIONS.read_text())
    else:
        if github('user')['login'].lower() != args.account.lower():
            raise RuntimeError('Use a GitHub CLI session for the website account to enumerate its organizations.')
        memberships = github('user/orgs?per_page=100', paginated=True)
        known = []
    organizations = sorted({
        login.lower(): login for login in [*known, *(org['login'] for page in memberships for org in page)]
    }.values(), key=str.lower)
    endpoints = [
        f'users/{args.account}/repos?type=owner&per_page=100',
        *(f'orgs/{name}/repos?type=public&per_page=100' for name in organizations),
    ]
    previous_repos = {repo['id']: repo for repo in previous.get('repositories', [])}
    with ThreadPoolExecutor(max_workers=4) as pool:
        repositories = sorted(
            [repo for group in pool.map(public_repositories, endpoints) for repo in group],
            key=lambda repo: repo['id'].lower(),
        )
        print(f'Found {len(repositories)} public repositories across the account and {len(organizations)} organizations.', flush=True)
        ids = {repo['id'].lower(): repo['id'] for repo in repositories}
        same_targets = ids == {key.lower(): key for key in previous_repos}

        def refresh(repo):
            saved = previous_repos.get(repo['id'], {})
            # Recheck documentation references whenever the set of public targets changes.
            unchanged = args.ci and same_targets and all(
                saved.get(field) == repo[field] for field in ('id', 'updated', 'language', 'size', 'fork')
            ) and (
                all(field in saved for field in EVIDENCE_FIELDS)
                and saved.get('defaultBranch', repo['defaultBranch']) == repo['defaultBranch']
            )
            repo = {**repo, **{field: saved[field] for field in EVIDENCE_FIELDS}} if unchanged else evidence(repo, ids)
            rules = exclusions.get(repo['id'].lower())
            if not rules:
                return repo
            if unchanged and repo['language']:
                # GitHub's language analysis can finish after the repository listing updates.
                repo['languages'] = dict(sorted(github(f'repos/{repo["id"]}/languages').items()))
                if (
                    repo['languages'] == saved['languages']
                    and 'sourceLanguages' in saved
                    and saved.get('languageAudit', {}).get('rules') == exclusions_digest(rules)
                ):
                    return {**repo, 'sourceLanguages': saved['sourceLanguages'], 'languageAudit': saved['languageAudit']}
            return source_languages(repo, rules)

        repositories = list(pool.map(refresh, repositories))
    result = {'account': args.account, 'organizationsChecked': len(organizations), 'repositories': repositories}
    check_snapshot(result, exclusions)
    if all(previous.get(field) == value for field, value in result.items()):
        print('Repository metadata is current.')
        return
    result['retrieved'] = datetime.now(timezone.utc).date().isoformat()
    OUTPUT.write_text(dumps(result, indent=2, ensure_ascii=False) + '\n')
    print(f'Indexed repository documentation and language snapshots in {OUTPUT.relative_to(ROOT)}.')


if __name__ == '__main__':
    main()
