// A seeded point cloud. Draw the far rings, the globe, then the near rings.
(() => {
  const sky = document.querySelector('#sky');
  const ctx = sky.getContext('2d');
  let seed;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function draw() {
    seed = 2728;
    const w = sky.clientWidth, h = sky.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    sky.width = w * scale;
    sky.height = h * scale;
    ctx.scale(scale, scale);
    const small = w < 670;
    const radius = small ? 35 : Math.min(w * .059, 71);
    const cx = w * (small ? .5 : .801), cy = small ? 57 : h * .485;
    function dot(x, y, r, light) {
      ctx.globalAlpha = Math.max(0, Math.min(light, 1));
      ctx.fillRect(x, y, r, r);
    }
    ctx.fillStyle = '#ffdda4';
    for (let i = 0; i < w * 2; i++) {
      const x = random() * w;
      dot(x, random() * h, .4 + random() ** 5 * 1.5, random() * (small ? .45 : x / w * .66));
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(radius, radius);
    ctx.rotate(-.255);
    function belt(front) {
      ctx.fillStyle = '#ffd48c';
      for (let i = 0; i < 17000; i++) {
        const angle = Math.PI * random() * (front ? 1 : -1);
        const band = random();
        const distance = band < .53 ? 1.37 + random() * .56 :
          band < .76 ? 2.02 + random() * .24 :
          band < .87 ? 2.4 + random() * .038 : 1.2 + random() ** 2 * 3.9;
        const haze = distance > 2.5 ? .23 : .055;
        dot(Math.cos(angle) * distance, Math.sin(angle) * distance * .212 +
          (random() - .5) * haze, .007 + random() * .016,
          random() * (distance > 2.5 ? .45 : .89));
      }
    }
    belt(false);
    ctx.globalAlpha = 1;
    const shade = ctx.createRadialGradient(-.66, -.75, .02, 0, 0, 1);
    shade.addColorStop(0, '#e2ad62');
    shade.addColorStop(.36, '#75502b');
    shade.addColorStop(.88, '#1e1814');
    shade.addColorStop(1, '#49311e');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe3a8';
    for (let i = 0; i < 27000; i++) {
      const y = random() * 2 - 1, a = Math.PI * random();
      const x = Math.sqrt(1 - y * y) * Math.cos(a);
      const z = Math.sqrt(1 - y * y) * Math.sin(a);
      const latitude = y + z * .19;
      const light = .39 - .52 * y - .35 * x + .12 * Math.sin(latitude * 56) +
        .07 * Math.sin(latitude * 135);
      dot(x, y, .007 + random() * .013, light * random() + .09);
    }
    belt(true);
    ctx.restore();
  }
  new ResizeObserver(draw).observe(sky);
})();
