// Scenarios for the iOS Simulator (tests/tools/sim.js): played inside the page, each "shot <name>" asks for a screenshot.
(() => {
  const log = m => fetch('/sim-log?m=' + encodeURIComponent(m)).catch(() => {});
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await wait(100); } throw new Error('timed out'); };
  const $ = s => document.querySelector(s);
  const shot = async name => { await wait(700); log('shot ' + name); await wait(1600); };
  const type = (sel, text) => { const i = $(sel); i.focus(); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const scrollIn = async (el, to) => { const from = el.scrollTop, n = 24; for (let k = 1; k <= n; k++) { el.scrollTop = from + (to - from) * k / n; await new Promise(requestAnimationFrame); } };
  window.addEventListener('error', e => log('error ' + e.message));

  const RUNS = {
    /* a search with more results than fit, scrolled to the bottom in steps, as a finger would */
    async search() {
      type('#q', 'ibrahim');
      await until(() => document.querySelectorAll('#results [data-add]').length > 5 && !$('#results .wait'));
      await wait(2500);   // posters
      $('#q').blur();
      await shot('top');
      const box = $('#results');
      const end = box.scrollHeight - box.clientHeight;
      for (const [i, f] of [.33, .66, 1].entries()) { await scrollIn(box, end * f); await shot('scrolled-' + (i + 1)); }
    },
    /* the cards that cast a shadow: reviews and the reaction picker, the confirm dialog, the import sheet */
    async overlays() {
      location.hash = '#/film/666277'; await wait(2000);
      const rv = document.querySelector('.review'); if (rv) rv.scrollIntoView({ block: 'center' }); await wait(700); await shot('reviews');
      const react = document.querySelector('[data-react]'); if (react) { react.click(); await wait(700); await shot('react-pick'); document.body.click(); await wait(400); }
      window.scrollTo(0, document.body.scrollHeight); await wait(600);
      $('#f-del').click(); await wait(900); await shot('confirm'); document.querySelector('.ask-ov [data-a="no"]').click(); await wait(500);
      location.hash = '#/'; await wait(1500); $('#btn-import').click(); await wait(1200); await shot('import-sheet');
      history.back(); await wait(1500); await shot('after-back');
    },
    /* the books shelf once the covers have had time to come */
    async books() { $('.sections a[data-sec="book"]').click(); await wait(8000); await shot('shelf'); },
    /* every section from the bottom bar, then a film, a show, a book, a notebook page and the profile, each scrolled to its end */
    async tour() {
      for (const sec of ['film', 'show', 'book', 'notes', 'us', 'map']) { $(`.sections a[data-sec="${sec}"]`).click(); await wait(1800); await shot(sec); }
      const open = async (sec, name) => {
        $(`.sections a[data-sec="${sec}"]`).click(); await wait(1200);
        const a = await until(() => $(sec === 'notes' ? '.note-card' : '#grid a.ticket')); a.click(); await wait(2200); await shot(name);
        window.scrollTo(0, document.body.scrollHeight); await wait(900); await shot(name + '-end');
      };
      await open('film', 'film-page'); await open('show', 'show-page'); await open('book', 'book-page'); await open('notes', 'note-page');
      location.hash = '#/profile'; await wait(1800); await shot('profile'); window.scrollTo(0, document.body.scrollHeight); await wait(900); await shot('profile-end');
    },
  };

  (async () => {
    try {
      await until(() => document.querySelector('#grid .ticket, .greet'));
      await wait(800);
      const g = $('.greet'); if (g) { g.click(); await wait(900); }
      await RUNS[window.SIM_RUN]();
      log('done');
    } catch (e) { log('error ' + e.message); log('done'); }
  })();
})();
