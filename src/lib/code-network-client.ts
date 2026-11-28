import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, select } from 'd3';
import type { ConnectionKind } from './code-catalogue';

export interface NetworkNode { id: string; title: string; kind: 'library' | 'application' | 'project' }
export interface NetworkEdge { source: string; target: string; kind: ConnectionKind }
interface LayoutNode extends NetworkNode { x: number; y: number; radius: number }
interface LayoutEdge { source: LayoutNode; target: LayoutNode; kind: ConnectionKind }

export function createCodeNetwork(
  host: HTMLElement,
  nodes: NetworkNode[],
  edges: NetworkEdge[],
  onSelect: (id: string) => void,
) {
  let selected: string | null = null;
  let enabled = new Set<ConnectionKind>(['research', 'reference', 'subject']);
  let width = 0;

  function paintSelection() {
    const neighbors = new Set([selected]);
    for (const edge of edges) {
      if (!enabled.has(edge.kind)) continue;
      if (edge.source === selected) neighbors.add(edge.target);
      if (edge.target === selected) neighbors.add(edge.source);
    }
    const svg = select(host).select('svg');
    svg.selectAll<SVGLineElement, LayoutEdge>('.code-network-edge')
      .style('display', edge => enabled.has(edge.kind) ? null : 'none')
      .classed('incident', edge => edge.source.id === selected || edge.target.id === selected)
      .classed('muted', edge => selected !== null && edge.source.id !== selected && edge.target.id !== selected);
    svg.selectAll<SVGGElement, LayoutNode>('.code-network-node')
      .attr('aria-pressed', node => String(node.id === selected))
      .classed('muted', node => selected !== null && !neighbors.has(node.id));
  }

  function layout() {
    const measured = Math.round(host.clientWidth);
    if (measured < 1 || measured === width) return;
    width = measured;
    const narrow = width < 520;
    const height = narrow ? 510 : Math.max(385, Math.min(455, Math.round(width * .51)));
    const layoutNodes: LayoutNode[] = nodes.map(node => ({
      ...node, x: NaN, y: NaN, radius: Math.max(24, node.title.length * 3 + 7),
    }));
    const layoutEdges = edges.map(edge => ({ ...edge }));
    const simulation = forceSimulation(layoutNodes)
      .force('links', forceLink(layoutEdges).id((node: LayoutNode) => node.id)
        .distance(edge => edge.kind === 'subject' ? (narrow ? 76 : 112) : (narrow ? 62 : 93))
        .strength(edge => edge.kind === 'subject' ? .12 : .46))
      .force('charge', forceManyBody().strength(narrow ? -65 : -135))
      .force('collision', forceCollide<LayoutNode>(node => node.radius).iterations(3))
      .force('x', forceX<LayoutNode>(node => width * (narrow ? .5 : node.kind === 'project' ? .76 : .39)).strength(narrow ? .10 : .14))
      .force('y', forceY<LayoutNode>(node => height * (narrow ? node.kind === 'project' ? .68 : .38 : .46)).strength(narrow ? .09 : .08))
      .stop();
    for (let tick = 0; tick < 230; tick++) {
      simulation.tick();
      for (const node of layoutNodes) {
        const gutter = Math.max(node.radius, 15);
        node.x = Math.max(gutter, Math.min(width - gutter, node.x));
        node.y = Math.max(22, Math.min(height - 29, node.y));
      }
    }

    host.replaceChildren();
    const svg = select(host).append('svg')
      .attr('class', 'code-network-svg')
      .attr('viewBox', '0 0 ' + width + ' ' + height)
      .attr('width', width).attr('height', height)
      .attr('role', 'group').attr('aria-label', 'Network of software and research projects');

    const settled = (layoutEdges as unknown as LayoutEdge[]).sort((a, b) =>
      Number(a.kind !== 'subject') - Number(b.kind !== 'subject')
    );
    svg.append('g').attr('aria-hidden', 'true')
      .selectAll('line').data(settled).join('line')
      .attr('class', 'code-network-edge').attr('data-kind', edge => edge.kind)
      .attr('x1', edge => edge.source.x).attr('y1', edge => edge.source.y)
      .attr('x2', edge => edge.target.x).attr('y2', edge => edge.target.y);

    const items = svg.append('g').selectAll('g').data(layoutNodes).join('g')
      .attr('class', 'code-network-node')
      .attr('data-kind', node => node.kind)
      .attr('data-node-id', node => node.id)
      .attr('role', 'button').attr('tabindex', 0)
      .attr('aria-controls', 'connection-evidence')
      .attr('aria-label', node => node.title + ', ' + (node.kind === 'project' ? 'research project' : node.kind))
      .attr('transform', node => 'translate(' + node.x + ',' + node.y + ')')
      .on('click', (_, node) => onSelect(node.id))
      .on('keydown', (event: KeyboardEvent, node) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect(node.id);
      });
    items.append('circle').attr('class', 'code-network-target').attr('r', 14);
    items.append('circle').attr('class', 'code-network-halo').attr('r', 10);
    items.filter(node => node.kind === 'library')
      .append('circle').attr('class', 'code-network-mark').attr('r', 5.5);
    items.filter(node => node.kind === 'application')
      .append('rect').attr('class', 'code-network-mark').attr('x', -4).attr('y', -4).attr('width', 8).attr('height', 8)
      .attr('transform', 'rotate(45)');
    items.filter(node => node.kind === 'project')
      .append('rect').attr('class', 'code-network-mark').attr('x', -4.5).attr('y', -4.5).attr('width', 9).attr('height', 9);
    items.append('text').attr('aria-hidden', 'true').attr('text-anchor', 'middle').attr('y', 20).text(node => node.title);
    paintSelection();
  }

  const observer = new ResizeObserver(layout);
  observer.observe(host);
  layout();
  return {
    select(id: string | null) { selected = id; paintSelection(); },
    filter(kinds: Set<ConnectionKind>) { enabled = kinds; paintSelection(); },
    disconnect() { observer.disconnect(); },
  };
}
