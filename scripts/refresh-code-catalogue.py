"""Snapshot public repositories and content evidence using the GitHub CLI."""
from argparse import ArgumentParser
from base64 import b64decode
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from json import JSONDecodeError, JSONDecoder, dumps, loads
from pathlib import Path
import re
from subprocess import run

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'src/data/code-catalogue.json'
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
    languages = github(f'repos/{repo["id"]}/languages', missing=True) if repo['language'] else {}
    return {
        **repo,
        'languages': languages or {},
        'sources': [{'file': item['file'], 'url': item['url']} for item in sources],
        'subjects': subjects,
        'references': sorted(
            [{'repo': target, 'url': url} for target, url in references.items()],
            key=lambda item: item['repo'].lower(),
        ),
    }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--account', default='aaronstevenwhite')
    args = parser.parse_args()
    if github('user')['login'].lower() != args.account.lower():
        raise RuntimeError('Use a GitHub CLI session for the website account to enumerate its organizations.')
    memberships = github('user/orgs?per_page=100', paginated=True)
    organizations = sorted({org['login'] for page in memberships for org in page}, key=str.lower)
    endpoints = [
        f'users/{args.account}/repos?type=owner&per_page=100',
        *(f'orgs/{name}/repos?type=public&per_page=100' for name in organizations),
    ]
    with ThreadPoolExecutor(max_workers=6) as pool:
        repositories = sorted(
            [repo for group in pool.map(public_repositories, endpoints) for repo in group],
            key=lambda repo: repo['id'].lower(),
        )
        inventory = {
            'account': args.account,
            'organizationsChecked': len(organizations),
            'retrieved': datetime.now(timezone.utc).date().isoformat(),
        }
        print(f'Found {len(repositories)} public repositories across the account and {len(organizations)} organizations.', flush=True)
        ids = {repo['id'].lower(): repo['id'] for repo in repositories}
        repositories = list(pool.map(lambda repo: evidence(repo, ids), repositories))
    OUTPUT.write_text(dumps({**inventory, 'repositories': repositories}, indent=2, ensure_ascii=False) + '\n')
    print(f'Indexed repository documentation and language snapshots in {OUTPUT.relative_to(ROOT)}.')


if __name__ == '__main__':
    main()
