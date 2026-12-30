import type { PlayerShape } from '../../shared/protocol.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The avatar shape in the player's hue. Colour is never the only cue: the shape differs too. */
export function createAvatar(shape: PlayerShape, color: string, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'avatar');
  svg.setAttribute('aria-hidden', 'true');

  let element: SVGElement;
  if (shape === 'circle') {
    element = document.createElementNS(SVG_NS, 'circle');
    element.setAttribute('cx', '12');
    element.setAttribute('cy', '12');
    element.setAttribute('r', '10');
  } else if (shape === 'square') {
    element = document.createElementNS(SVG_NS, 'rect');
    element.setAttribute('x', '2');
    element.setAttribute('y', '2');
    element.setAttribute('width', '20');
    element.setAttribute('height', '20');
    element.setAttribute('rx', '3');
  } else {
    element = document.createElementNS(SVG_NS, 'polygon');
    element.setAttribute('points', '12,2 22,21 2,21');
  }
  element.setAttribute('fill', color);
  svg.append(element);
  return svg;
}

/** A number badge beside the avatar: the third, shape-independent identity cue. */
export function createNumberBadge(number: number): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = String(number);
  return badge;
}
