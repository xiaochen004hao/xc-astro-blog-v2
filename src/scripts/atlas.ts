type AtlasDatum = { id: string; title: string; description: string; tags: string[]; kind: 'blog' | 'notes'; url: string; date: string };
type Node = AtlasDatum & { x: number; y: number; vx: number; vy: number; radius: number; connections: number };
type Link = { source: number; target: number; weight: number };

export function initAtlas() {
  const canvas = document.querySelector<HTMLCanvasElement>('#atlas-canvas');
  const payload = document.querySelector<HTMLScriptElement>('#atlas-data');
  const shell = document.querySelector<HTMLElement>('.atlas-shell');
  if (!canvas || !payload || !shell || canvas.dataset.atlasInitialized === 'true') return;
  canvas.dataset.atlasInitialized = 'true';
  let data: AtlasDatum[] = [];
  try { data = JSON.parse(payload.textContent || '[]'); } catch { return; }
  const ctx = canvas!.getContext('2d', { alpha: true });
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let scale = 1;
  let hasFit = false;
  let offsetX = 0;
  let offsetY = 0;
  let filter: 'all' | 'blog' | 'notes' = 'all';
  let hovered = -1;
  let dragged = -1;
  let panning = false;
  let lastX = 0;
  let lastY = 0;
  let moved = false;
  let downX = 0;
  let downY = 0;
  let frame = 0;
  let visible = true;
  const tooltip = shell!.querySelector<HTMLElement>('[data-atlas-tooltip]');

  const nodes: Node[] = data.map((item, index) => {
    const angle = index * 2.39996;
    const radius = 90 + Math.sqrt(index) * 38;
    return {
      ...item,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * .7,
      vx: 0, vy: 0, radius: item.kind === 'blog' ? 6 : 4.5, connections: 0,
    };
  });
  const links: Link[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const shared = nodes[i].tags.filter((tag) => nodes[j].tags.includes(tag)).length;
      if (shared) {
        links.push({ source: i, target: j, weight: shared });
        nodes[i].connections += shared;
        nodes[j].connections += shared;
      }
    }
  }
  nodes.forEach((node) => { node.radius += Math.min(node.connections * .35, 7); });

  function simulate() {
    for (let iteration = 0; iteration < 220; iteration += 1) {
      for (let i = 0; i < nodes.length; i += 1) {
        const a = nodes[i];
        a.vx += -a.x * .0008;
        a.vy += -a.y * .0008;
        for (let j = i + 1; j < nodes.length; j += 1) {
          const b = nodes[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let distance = Math.sqrt(dx * dx + dy * dy) || 1;
          if (distance < 105) {
            const force = (105 - distance) * .006;
            dx /= distance; dy /= distance;
            a.vx += dx * force; a.vy += dy * force;
            b.vx -= dx * force; b.vy -= dy * force;
          }
        }
      }
      for (const link of links) {
        const a = nodes[link.source];
        const b = nodes[link.target];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = (distance - 150) * .0009 * link.weight;
        const fx = dx / distance * force;
        const fy = dy / distance * force;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      }
      nodes.forEach((node) => {
        node.vx *= .82; node.vy *= .82;
        if (dragged !== nodes.indexOf(node)) { node.x += node.vx; node.y += node.vy; }
      });
    }
  }
  simulate();

  function fitGraph() {
    const maxX = Math.max(120, ...nodes.map((node) => Math.abs(node.x)));
    const maxY = Math.max(100, ...nodes.map((node) => Math.abs(node.y)));
    return Math.max(.45, Math.min(1.65, Math.min(width * .74 / (maxX * 2), height * .76 / (maxY * 2))));
  }

  function resize() {
    const rect = shell!.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas!.width = Math.round(width * dpr);
    canvas!.height = Math.round(height * dpr);
    canvas!.style.width = `${width}px`;
    canvas!.style.height = `${height}px`;
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    offsetX = width / 2;
    offsetY = height / 2;
    if (!hasFit) { scale = fitGraph(); hasFit = true; }
    draw();
  }

  function color(node: Node) {
    const style = getComputedStyle(document.documentElement);
    return node.kind === 'blog' ? style.getPropertyValue('--accent').trim() || '#377585' : style.getPropertyValue('--accent-violet').trim() || '#7b4fd6';
  }

  function cssToken(name: string, fallback: string) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function visibleNode(index: number) { return filter === 'all' || nodes[index].kind === filter; }

  function draw(time = 0) {
    if (!ctx || !visible) return;
    ctx!.clearRect(0, 0, width, height);
    ctx!.save();
    ctx!.translate(offsetX, offsetY);
    ctx!.scale(scale, scale);

    for (const link of links) {
      if (!visibleNode(link.source) || !visibleNode(link.target)) continue;
      const a = nodes[link.source];
      const b = nodes[link.target];
      const highlighted = hovered === link.source || hovered === link.target;
      ctx!.beginPath();
      ctx!.moveTo(a.x, a.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      ctx!.quadraticCurveTo(midX, midY - 8, b.x, b.y);
      ctx!.strokeStyle = highlighted ? color(a) : cssToken('--muted', '#78968e');
      ctx!.globalAlpha = highlighted ? .55 : .18 + Math.min(link.weight * .045, .15);
      ctx!.lineWidth = highlighted ? 1.2 : .7;
      ctx!.stroke();
    }
    ctx!.globalAlpha = 1;

    nodes.forEach((node, index) => {
      if (!visibleNode(index)) return;
      const active = hovered === index;
      const pulse = reduced ? 0 : Math.sin(time / 1700 + index) * 1.2;
      const radius = node.radius + (active ? 3 : 0);
      ctx!.beginPath();
      ctx!.arc(node.x, node.y, radius + 8 + pulse, 0, Math.PI * 2);
      ctx!.fillStyle = color(node);
      ctx!.globalAlpha = active ? .13 : .035;
      ctx!.fill();
      ctx!.globalAlpha = 1;
      ctx!.beginPath();
      if (node.kind === 'notes') {
        ctx!.rect(node.x - radius * .7, node.y - radius * .7, radius * 1.4, radius * 1.4);
      } else {
        ctx!.arc(node.x, node.y, radius, 0, Math.PI * 2);
      }
      ctx!.fillStyle = color(node);
      ctx!.globalAlpha = active || hovered < 0 ? .95 : .68;
      ctx!.fill();
      ctx!.globalAlpha = 1;
      if (active || node.connections >= 16 || scale > 1.35) {
        ctx!.font = `${active ? 600 : 400} ${active ? 12 : 10}px "Space Grotesk Variable", "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx!.fillStyle = active ? color(node) : cssToken('--muted', '#8ba79f');
        ctx!.textAlign = 'center';
        ctx!.fillText(node.title.length > 18 ? `${node.title.slice(0, 18)}…` : node.title, node.x, node.y + radius + 18);
      }
    });
    ctx!.restore();
    if (!reduced && hovered < 0 && !dragged) frame = requestAnimationFrame(draw);
  }

  function hitTest(clientX: number, clientY: number) {
    const rect = canvas!.getBoundingClientRect();
    const x = (clientX - rect.left - offsetX) / scale;
    const y = (clientY - rect.top - offsetY) / scale;
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      if (!visibleNode(i)) continue;
      const node = nodes[i];
      if (Math.hypot(x - node.x, y - node.y) <= node.radius + 12) return i;
    }
    return -1;
  }

  function showTooltip(index: number, clientX: number, clientY: number) {
    if (!tooltip) return;
    if (index < 0) { tooltip.classList.remove('is-visible'); return; }
    const node = nodes[index];
    tooltip.querySelector('[data-tooltip-kind]')!.textContent = node.kind === 'blog' ? 'ARTICLE / 长文' : 'NOTE / 闪念';
    tooltip.querySelector('[data-tooltip-title]')!.textContent = node.title;
    tooltip.querySelector('[data-tooltip-description]')!.textContent = node.description || node.tags.join(' · ');
    const link = tooltip.querySelector<HTMLAnchorElement>('a')!;
    link.href = node.url;
    tooltip.classList.add('is-visible');
    const rect = shell!.getBoundingClientRect();
    const left = Math.min(Math.max(12, clientX - rect.left + 16), width - 292);
    const top = Math.min(Math.max(12, clientY - rect.top + 16), height - 180);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  canvas!.addEventListener('pointerdown', (event) => {
    canvas!.setPointerCapture(event.pointerId);
    lastX = event.clientX; lastY = event.clientY; downX = event.clientX; downY = event.clientY; moved = false;
    const hit = hitTest(event.clientX, event.clientY);
    if (hit >= 0) dragged = hit; else panning = true;
  });
  canvas!.addEventListener('pointermove', (event) => {
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) moved = true;
    if (dragged >= 0) {
      const node = nodes[dragged];
      node.x += dx / scale; node.y += dy / scale; node.vx = 0; node.vy = 0;
      showTooltip(-1, 0, 0);
    } else if (panning) {
      offsetX += dx; offsetY += dy;
    } else {
      hovered = hitTest(event.clientX, event.clientY);
      canvas!.style.cursor = hovered >= 0 ? 'pointer' : 'grab';
      showTooltip(hovered, event.clientX, event.clientY);
    }
    lastX = event.clientX; lastY = event.clientY;
    cancelAnimationFrame(frame); draw();
  });
  const endPointer = (event: PointerEvent) => {
    if (dragged >= 0 && !moved) location.href = nodes[dragged].url;
    dragged = -1; panning = false;
    if (canvas!.hasPointerCapture(event.pointerId)) canvas!.releasePointerCapture(event.pointerId);
  };
  canvas!.addEventListener('pointerup', endPointer);
  canvas!.addEventListener('pointercancel', () => { dragged = -1; panning = false; });
  canvas!.addEventListener('pointerleave', () => { hovered = -1; showTooltip(-1, 0, 0); draw(); });
  canvas!.addEventListener('wheel', (event) => {
    event.preventDefault();
    const rect = canvas!.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const next = Math.max(.45, Math.min(2.4, scale * (event.deltaY > 0 ? .92 : 1.08)));
    offsetX = mx - (mx - offsetX) * (next / scale);
    offsetY = my - (my - offsetY) * (next / scale);
    scale = next;
    cancelAnimationFrame(frame); draw();
  }, { passive: false });

  shell!.querySelectorAll<HTMLButtonElement>('[data-atlas-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      filter = button.dataset.atlasFilter as typeof filter;
      shell!.querySelectorAll('[data-atlas-filter]').forEach((other) => other.classList.toggle('is-active', other === button));
      hovered = -1; showTooltip(-1, 0, 0); draw();
    });
  });
  shell!.querySelector('[data-atlas-reset]')?.addEventListener('click', () => {
    scale = fitGraph(); offsetX = width / 2; offsetY = height / 2; draw();
  });
  shell!.querySelector('[data-atlas-random]')?.addEventListener('click', () => {
    const pool = nodes.map((_, index) => index).filter(visibleNode);
    const index = pool[Math.floor(Math.random() * pool.length)];
    if (index >= 0) location.href = nodes[index].url;
  });
  shell!.querySelector('[data-atlas-zoom-in]')?.addEventListener('click', () => { scale = Math.min(2.4, scale * 1.15); draw(); });
  shell!.querySelector('[data-atlas-zoom-out]')?.addEventListener('click', () => { scale = Math.max(.45, scale / 1.15); draw(); });
  window.addEventListener('sj:theme', () => draw());
  new ResizeObserver(resize).observe(shell);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) draw(); else cancelAnimationFrame(frame);
  });
  observer.observe(shell);
  resize();
}
