// LateTitleCard 3.0 — scroll interactions
(function () {
  // mobile nav
  var toggle = document.querySelector('.nav-toggle');
  var menu = document.querySelector('.nav ul');
  if (toggle && menu) toggle.addEventListener('click', function () { menu.classList.toggle('open'); });

  // reading progress bar
  var bar = document.querySelector('.progress');
  if (bar) {
    window.addEventListener('scroll', function () {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
    }, { passive: true });
  }

  // parallax on hero/cover backgrounds
  var layers = [].slice.call(document.querySelectorAll('.hero .bg, .cover .bg'));
  if (layers.length) {
    window.addEventListener('scroll', function () {
      var y = window.pageYOffset;
      layers.forEach(function (el) {
        var rect = el.parentElement.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < window.innerHeight) {
          el.style.transform = 'scale(1.12) translateY(' + (y * 0.18) + 'px)';
        }
      });
    }, { passive: true });
  }

  // scroll reveal
  var reveals = [].slice.call(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && reveals.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  // animate score rings when visible
  var rings = [].slice.call(document.querySelectorAll('.ring[data-p]'));
  if ('IntersectionObserver' in window && rings.length) {
    var rio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          var el = e.target, target = +el.dataset.p, cur = 0;
          var step = function () { cur += target / 24; if (cur >= target) cur = target;
            el.style.setProperty('--p', cur); if (cur < target) requestAnimationFrame(step); };
          step(); rio.unobserve(el);
        }
      });
    }, { threshold: 0.5 });
    rings.forEach(function (el) { rio.observe(el); });
  }
})();
