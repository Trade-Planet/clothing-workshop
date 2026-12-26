// Says so when the browser lacks something the page can't do without. Kept simple and
// apart from the rest, so that it also runs in browsers where the rest does not.
(function () {
  function works(test) {
    try { return Boolean(test()); } catch (err) { return false; }
  }
  function graphics() {
    var canvas = document.createElement('canvas');
    var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    var lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext(); // there can only be a few at a time
    return gl;
  }
  function storage() {
    localStorage.setItem('test', '1');
    localStorage.removeItem('test');
    return indexedDB;
  }
  var lacks = '';
  if (!works(function () { return HTMLScriptElement.supports('importmap') && CSS.supports('selector(:has(a))'); })) lacks = 'new';
  else if (!works(graphics)) lacks = 'graphics';
  else if (!works(storage)) lacks = 'storage';
  if (!lacks) return;
  document.getElementById('needs').hidden = false;
  document.getElementById('needs-' + lacks).hidden = false;
})();
