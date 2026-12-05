const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(pointer: fine)');
let controller: AbortController | null = null;
let frame = 0;

type Particle = { x: number; y: number; vx: number; vy: number; radius: number; alpha: number; phase: number };

export function initAmbient() {
  controller?.abort();
  cancelAnimationFrame(frame);
  controller = new AbortController();
  const { signal } = controller;
  const root = document.documentElement;
  const glow = document.querySelector<HTMLElement>('[data-grid-glow]');
  const canvas = document.querySelector<HTMLCanvasElement>('[data-dust]');
  const motionEnabled = () => !motionQuery.matches && !root.classList.contains('motion-off');
  addEventListener('sj:motion', () => initAmbient(), { signal });
  if (!motionEnabled()) glow?.classList.remove('is-active');

  if (glow && finePointer.matches && motionEnabled()) {
    let targetX = -600;
    let targetY = -600;
    let currentX = targetX;
    let currentY = targetY;
    let visible = false;
    let glowFrame = 0;
    const renderGlow = () => {
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      glow.style.setProperty('--glow-x', `${currentX.toFixed(1)}px`);
      glow.style.setProperty('--glow-y', `${currentY.toFixed(1)}px`);
      if (visible) glowFrame = requestAnimationFrame(renderGlow);
    };
    const move = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      if (!visible) {
        visible = true;
        glow.classList.add('is-active');
        glowFrame = requestAnimationFrame(renderGlow);
      }
    };
    const leave = () => {
      visible = false;
      glow.classList.remove('is-active');
      cancelAnimationFrame(glowFrame);
    };
    addEventListener('pointermove', move, { passive: true, signal });
    document.documentElement.addEventListener('mouseleave', leave, { signal });
    signal.addEventListener('abort', () => cancelAnimationFrame(glowFrame), { once: true });
  }

  if (!canvas) return;
  if (!motionEnabled()) {
    canvas.hidden = true;
    const existing = document.querySelector<HTMLCanvasElement>('[data-dust]');
    if (existing) existing.getContext('2d')?.clearRect(0, 0, existing.width, existing.height);
    return;
  }
  const context = canvas.getContext('2d');
  if (!context) {
    canvas.hidden = true;
    return;
  }

  canvas.hidden = false;
  const dpr = Math.min(1.75, devicePixelRatio || 1);
  let width = innerWidth;
  let height = innerHeight;
  let particles: Particle[] = [];
  let mouseX = -9999;
  let mouseY = -9999;
  let inView = true;
  let lastTime = 0;

  const makeParticles = () => {
    const count = Math.min(48, Math.max(18, Math.round(width * height / 42000)));
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.12,
      vy: -0.04 - Math.random() * 0.13,
      radius: 0.55 + Math.random() * 1.35,
      alpha: 0.18 + Math.random() * 0.32,
      phase: Math.random() * Math.PI * 2,
    }));
  };
  const resize = () => {
    width = innerWidth;
    height = innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeParticles();
  };
  const move = (event: PointerEvent) => {
    if (!finePointer.matches) return;
    mouseX = event.clientX;
    mouseY = event.clientY;
  };
  const leave = () => { mouseX = -9999; mouseY = -9999; };

  const draw = (time: number) => {
    frame = requestAnimationFrame(draw);
    if (document.hidden || !inView || time - lastTime < 30) return;
    lastTime = time;
    context.clearRect(0, 0, width, height);
    const dark = root.dataset.theme === 'dark';
    for (const particle of particles) {
      particle.x += particle.vx + Math.sin(time / 3200 + particle.phase) * 0.045;
      particle.y += particle.vy;
      const dx = particle.x - mouseX;
      const dy = particle.y - mouseY;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared < 12100 && distanceSquared > 0.01) {
        const distance = Math.sqrt(distanceSquared);
        const force = (110 - distance) / 110;
        particle.x += (dx / distance) * force * 1.15;
        particle.y += (dy / distance) * force * 1.15;
      }
      if (particle.y < -10) { particle.y = height + 10; particle.x = Math.random() * width; }
      if (particle.x < -10) particle.x = width + 10;
      if (particle.x > width + 10) particle.x = -10;
      const twinkle = 0.72 + 0.28 * Math.sin(time / 1300 + particle.phase);
      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      context.fillStyle = dark
        ? `rgba(137, 229, 235, ${particle.alpha * twinkle})`
        : `rgba(55, 117, 133, ${particle.alpha * twinkle * 0.8})`;
      context.fill();
    }
  };

  resize();
  addEventListener('resize', resize, { passive: true, signal });
  addEventListener('pointermove', move, { passive: true, signal });
  document.documentElement.addEventListener('mouseleave', leave, { signal });
  const observer = new IntersectionObserver(([entry]) => { inView = Boolean(entry?.isIntersecting); }, { threshold: 0 });
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  frame = requestAnimationFrame(draw);
}
