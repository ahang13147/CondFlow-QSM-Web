(() => {
  const canvas = document.getElementById('slicepair');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const slider = document.getElementById('slice');
  const count = document.getElementById('sliceNumber');
  const atlas = new Image();

  function renderSlice() {
    const index = Number(slider.value) - 1;
    ctx.drawImage(atlas, (index % 5) * 480, Math.floor(index / 5) * 240, 480, 240, 0, 0, 480, 240);
    count.value = (index + 1) + ' / ' + slider.max;
  }

  atlas.onload = () => {
    renderSlice();
    slider.addEventListener('input', renderSlice);
    canvas.hidden = false;
    document.getElementById('sliceControl').hidden = false;
    document.getElementById('poster').hidden = true;
  };
  atlas.src = 'phantom_slices.png';
})();