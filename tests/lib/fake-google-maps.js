// A stand-in for the Google Maps JavaScript API, served in place of maps.googleapis.com in tests.
// It has the parts the app uses (Map, AdvancedMarkerElement, Place, AutocompleteSuggestion, LatLngBounds)
// and draws a plain grid with the pins on it, so screenshots show where things are. Places come from FAKE_PLACES.
(() => {
  const PLACES = window.__FAKE_PLACES || [
    { id: 'gp-riche', name: 'Café Riche', address: '17 Talaat Harb, Downtown, Cairo, Egypt', lat: 30.0503, lng: 31.2422 },
    { id: 'gp-fish', name: 'Fish Garden', address: 'Zamalek, Cairo, Egypt', lat: 30.0606, lng: 31.2203 },
    { id: 'gp-tiergarten', name: 'Tiergarten', address: 'Berlin, Germany', lat: 52.5145, lng: 13.3501 },
    { id: 'gp-arabic', name: 'مقهى الفيشاوي', address: 'خان الخليلي، القاهرة', lat: 30.0478, lng: 31.2622 },
  ];
  const calls = window.__maps = { sugg: 0, fetch: 0, maps: [], options: null };

  class LatLng {
    constructor(a, b) { if (typeof a === 'object') { this._lat = Number(a.lat); this._lng = Number(a.lng); } else { this._lat = a; this._lng = b; } }
    lat() { return this._lat; } lng() { return this._lng; } toJSON() { return { lat: this._lat, lng: this._lng }; }
  }
  const ll = p => p instanceof LatLng ? p : new LatLng(p);
  class LatLngBounds {
    constructor() { this.pts = []; }
    extend(p) { this.pts.push(ll(p)); return this; }
    isEmpty() { return !this.pts.length; }
    getCenter() { const n = this.pts.length; return new LatLng(this.pts.reduce((s, p) => s + p.lat(), 0) / n, this.pts.reduce((s, p) => s + p.lng(), 0) / n); }
  }
  class Events {
    constructor() { this._on = {}; }
    addListener(ev, fn) { (this._on[ev] = this._on[ev] || []).push(fn); return { remove: () => { this._on[ev] = this._on[ev].filter(f => f !== fn); } }; }
    _fire(ev, ...a) { (this._on[ev] || []).forEach(f => f(...a)); }
  }

  class Map extends Events {
    constructor(el, o) {
      super();
      calls.options = o; calls.maps.push(this);
      this.el = el; this.center = ll(o.center); this.zoom = o.zoom; this.markers = new Set();
      el.classList.add('fake-map'); el.dataset.scheme = o.colorScheme || '';
      const dark = o.colorScheme === 'DARK';
      const line = dark ? '#2a3038' : '#d5dde3';
      el.style.background = `repeating-linear-gradient(0deg, transparent 0 47px, ${line} 47px 48px), repeating-linear-gradient(90deg, transparent 0 47px, ${line} 47px 48px), ${dark ? '#1d2228' : '#e8eef2'}`;
      this.layer = document.createElement('div'); this.layer.style.cssText = 'position:absolute;inset:0;overflow:hidden';
      el.appendChild(this.layer);
      this.pois = PLACES.map(p => {
        const d = document.createElement('div');
        d.className = 'fake-poi'; d.dataset.poi = p.id; d.textContent = p.name;
        d.style.cssText = `position:absolute;font:12px sans-serif;color:${dark ? '#9fb0c0' : '#456'};padding:4px 6px;white-space:nowrap;cursor:pointer`;
        this.layer.appendChild(d); return { d, p: ll(p) };
      });
      el.addEventListener('click', e => {
        if (e.target.closest('.fake-marker')) return;
        const poi = e.target.closest('[data-poi]');
        this._fire('click', { latLng: this._at(e), placeId: poi ? poi.dataset.poi : undefined, stop() { this.stopped = true; } });
      });
      new ResizeObserver(() => this._draw()).observe(el);
      this._draw();
    }
    _scale() { return Math.pow(2, this.zoom) * 256 / 360; }
    _xy(p) { const s = this._scale(); return { x: this.el.clientWidth / 2 + (p.lng() - this.center.lng()) * s, y: this.el.clientHeight / 2 - (p.lat() - this.center.lat()) * s }; }
    _at(e) { const r = this.el.getBoundingClientRect(), s = this._scale(); return new LatLng(this.center.lat() - (e.clientY - r.top - r.height / 2) / s, this.center.lng() + (e.clientX - r.left - r.width / 2) / s); }
    _draw() {
      for (const { d, p } of this.pois) { const { x, y } = this._xy(p); d.style.left = x + 'px'; d.style.top = y + 'px'; }
      for (const m of this.markers) m._place();
    }
    setCenter(c) { this.center = ll(c); this._draw(); }
    panTo(c) { this.setCenter(c); }
    panBy(x, y) { const s = this._scale(); this.center = new LatLng(this.center.lat() - y / s, this.center.lng() + x / s); this._draw(); }
    getCenter() { return this.center; }
    setZoom(z) { this.zoom = z; this._draw(); }
    getZoom() { return this.zoom; }
    fitBounds(b) { if (b.isEmpty()) return; this.center = b.getCenter(); this.zoom = b.pts.length > 1 ? 4 : 15; this.fitted = b.pts.length; this._draw(); }
    getBounds() { return new LatLngBounds().extend(this.center); }
  }

  class AdvancedMarkerElement extends Events {
    constructor(o = {}) {
      super();
      this.el = document.createElement('div'); this.el.className = 'fake-marker';
      this.el.addEventListener('click', e => { e.stopPropagation(); this._fire('gmp-click', {}); });
      this._pos = o.position ? ll(o.position) : null;
      this.content = o.content || document.createElement('div');
      this.title = o.title || '';
      this.zIndex = o.zIndex;
      this.map = o.map || null;
    }
    /* like the real element: clicks arrive as 'gmp-click' through addEventListener (addListener is deprecated for markers) */
    addEventListener(ev, fn) { this.addListener(ev, fn); }
    set content(c) { this._content = c; this.el.replaceChildren(c); }
    get content() { return this._content; }
    set title(t) { this._title = t; this.el.title = t || ''; }
    get title() { return this._title; }
    set position(p) { this._pos = p ? ll(p) : null; this._place(); }
    get position() { return this._pos; }
    set map(m) {
      if (this._map === m) return;
      if (this._map) { this._map.markers.delete(this); this.el.remove(); }
      this._map = m;
      if (m) { m.markers.add(this); m.layer.appendChild(this.el); this._place(); }
    }
    get map() { return this._map; }
    _place() {
      if (!this._map || !this._pos) return;
      const { x, y } = this._map._xy(this._pos);
      this.el.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-100%);z-index:${this.zIndex || 1}`;
    }
  }

  class AutocompleteSessionToken {}
  class Place {
    constructor({ id }) { this.id = id; }
    async fetchFields() {
      calls.fetch++;
      const p = PLACES.find(x => x.id === this.id);
      if (!p) throw new Error('Place not found');
      this.displayName = p.name; this.formattedAddress = p.address; this.location = new LatLng(p.lat, p.lng);
      return { place: this };
    }
  }
  const AutocompleteSuggestion = {
    async fetchAutocompleteSuggestions(req) {
      calls.sugg++; calls.lastToken = req.sessionToken;
      const q = String(req.input || '').toLowerCase();
      const hits = PLACES.filter(p => (p.name + ' ' + p.address).toLowerCase().includes(q));
      return { suggestions: hits.map(p => ({ placePrediction: {
        placeId: p.id, text: { text: `${p.name}, ${p.address}` }, mainText: { text: p.name }, secondaryText: { text: p.address },
        toPlace: () => new Place({ id: p.id }),
      } })) };
    },
  };

  const libs = { core: { LatLng, LatLngBounds }, maps: { Map }, marker: { AdvancedMarkerElement }, places: { Place, AutocompleteSuggestion, AutocompleteSessionToken } };
  window.google = { maps: { importLibrary: async name => libs[name], LatLng, LatLngBounds } };
  const cb = new URL(document.currentScript.src).searchParams.get('callback');
  if (cb) setTimeout(() => window[cb] && window[cb](), 0);
})();
