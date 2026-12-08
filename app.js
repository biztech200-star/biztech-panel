// הדפדפן מדבר רק עם השרת שלנו (/api/...), אף פעם לא ישירות עם n8n.
(function () {
  // דף הכניסה: הודעת שגיאה
  var err = document.getElementById('err');
  if (err) {
    var e = new URLSearchParams(location.search).get('e');
    if (e) {
      err.textContent = e === 'wait' ? 'יותר מדי ניסיונות. נסי שוב בעוד רבע שעה.' : 'הסיסמה לא נכונה.';
      err.hidden = false;
    }
    return;
  }

  var list = document.getElementById('list');
  var count = document.getElementById('count');

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text; // textContent: לעולם לא מכניסים HTML מהנתונים
    return n;
  }
  function niceDate(d) {
    if (!d) return '';
    var p = String(d).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '.' + p[1] : d;
  }

  function render(items) {
    list.innerHTML = '';
    count.textContent = items.length === 0 ? 'אין פניות פתוחות 🎉' : items.length === 1 ? 'פנייה אחת מחכה לך' : items.length + ' פניות מחכות לך';
    items.forEach(function (it) {
      var card = el('article', 'card');
      var top = el('div', 'top');
      top.appendChild(el('h2', null, it.name || 'לקוח מהצ\'אט'));
      if (it.due_date) top.appendChild(el('span', 'due', 'לחזור עד ' + niceDate(it.due_date)));
      card.appendChild(top);
      if (it.phone) {
        var a = el('a', 'phone', it.phone);
        a.href = 'tel:' + String(it.phone).replace(/[^\d+]/g, '');
        a.dir = 'ltr';
        card.appendChild(a);
      }
      card.appendChild(el('p', 'summary', it.summary || 'אין סיכום'));
      var btn = el('button', 'done', 'טיפלתי ✓');
      btn.addEventListener('click', function () {
        btn.disabled = true;
        btn.textContent = 'מסמנת…';
        fetch('/api/done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) })
          .then(function (r) { if (!r.ok) throw new Error(); card.classList.add('gone'); setTimeout(load, 400); })
          .catch(function () { btn.disabled = false; btn.textContent = 'לא הצליח, לנסות שוב'; });
      });
      card.appendChild(btn);
      list.appendChild(card);
    });
  }

  function load() {
    fetch('/api/pending')
      .then(function (r) { if (r.status === 401) { location.href = '/'; return null; } if (!r.ok) throw new Error(); return r.json(); })
      .then(function (d) { if (d) render(d.items || []); })
      .catch(function () { count.textContent = 'לא הצלחתי לטעון את הפניות. נסי לרענן.'; });
  }

  document.getElementById('refresh').addEventListener('click', load);
  load();
  setInterval(load, 60000);
})();
