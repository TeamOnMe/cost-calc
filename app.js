/* Калькулятор себестоимости подлокотника
   Всё считается в браузере, данные хранятся только на телефоне/компьютере. */
(function () {
  'use strict';

  var STORE_STATE = 'cc.v2.state';
  var STORE_SAVED = 'cc.v2.saved';

  var PRESET_MATERIALS = [
    { name: 'Ткань / экокожа', qty: 0.35, unit: 'м²', price: 900 },
    { name: 'Поролон 20 мм', qty: 0.30, unit: 'м²', price: 350 },
    { name: 'Каркас (фанера, брус)', qty: 1, unit: 'компл', price: 180 },
    { name: 'Клей', qty: 0.08, unit: 'кг', price: 450 },
    { name: 'Нитки', qty: 0.05, unit: 'кат.', price: 120 },
    { name: 'Крепёж (саморезы, скобы)', qty: 1, unit: 'компл', price: 25 },
    { name: 'Упаковка', qty: 1, unit: 'шт', price: 35 }
  ];

  var PRESET_WORK = [
    { name: 'Раскрой', qty: 0.12, unit: 'ч', price: 450 },
    { name: 'Обивка', qty: 0.45, unit: 'ч', price: 550 },
    { name: 'Сборка', qty: 0.18, unit: 'ч', price: 500 },
    { name: 'Упаковка', qty: 0.05, unit: 'ч', price: 400 }
  ];

  function clone(a) { return JSON.parse(JSON.stringify(a)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function withIds(arr) { return arr.map(function (x) { var o = clone(x); o.id = uid(); return o; }); }

  function defaultState() {
    return {
      batch: 100,
      materials: withIds(PRESET_MATERIALS),
      work: withIds(PRESET_WORK),
      overMonthly: 180000,
      overQty: 300,
      extra: 30,
      defect: 2,
      markup: 35,
      vat: false,
      customerPrice: 0
    };
  }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function round2(n) { return Math.round(n * 100) / 100; }
  var rubFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  function rub(n) { return rubFmt.format(Math.round(n)) + ' ₽'; }
  function pct(n) { return (Math.round(n * 10) / 10).toLocaleString('ru-RU') + '%'; }

  // ── состояние ──
  var state;
  try {
    var raw = localStorage.getItem(STORE_STATE);
    state = raw ? JSON.parse(raw) : null;
  } catch (e) { state = null; }
  if (!state || !Array.isArray(state.materials)) state = defaultState();
  if (!Array.isArray(state.work)) state.work = withIds(PRESET_WORK);

  var $ = function (id) { return document.getElementById(id); };
  var matBox = $('matRows');
  var workBox = $('workRows');

  // ── строки ──
  function rowNode(kind, item) {
    var row = document.createElement('div');
    row.className = 'row';
    row.dataset.id = item.id;
    row.dataset.kind = kind;
    row.innerHTML =
      '<label class="name"><span class="cell-lbl">Название</span>' +
        '<input class="r-name" type="text" value="" placeholder="Название">' +
      '</label>' +
      '<label class="qty"><span class="cell-lbl">' + (kind === 'work' ? 'Часы' : 'Расход') + '</span>' +
        '<input class="r-qty" type="number" inputmode="decimal" min="0" step="0.01" value="">' +
      '</label>' +
      '<label class="unit"><span class="cell-lbl">Ед.</span>' +
        '<input class="r-unit" type="text" value="" placeholder="ед.">' +
      '</label>' +
      '<label class="price"><span class="cell-lbl">' + (kind === 'work' ? 'Ставка, ₽/час' : 'Цена за ед., ₽') + '</span>' +
        '<input class="r-price" type="number" inputmode="decimal" min="0" step="1" value="">' +
      '</label>' +
      '<div class="line-sum"><span class="cell-lbl">Сумма</span><b>0 ₽</b></div>' +
      '<button class="del" type="button" aria-label="Удалить строку">×</button>';
    row.querySelector('.r-name').value = item.name || '';
    row.querySelector('.r-qty').value = item.qty === 0 ? '0' : String(item.qty);
    row.querySelector('.r-unit').value = item.unit || '';
    row.querySelector('.r-price').value = item.price === 0 ? '0' : String(item.price);
    updateRowSum(row, item);
    return row;
  }

  function updateRowSum(row, item) {
    var b = row.querySelector('.line-sum b');
    if (b) b.textContent = rub(num(item.qty) * num(item.price));
  }

  function renderRows(kind) {
    var box = kind === 'materials' ? matBox : workBox;
    var list = state[kind];
    box.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('p');
      empty.className = 'hint';
      empty.style.margin = '0';
      empty.textContent = 'Пока пусто. Нажмите «Добавить» — или «Подставить типовые».';
      box.appendChild(empty);
      return;
    }
    list.forEach(function (item) { box.appendChild(rowNode(kind, item)); });
  }

  function bindRows(box, kind) {
    box.addEventListener('input', function (e) {
      var row = e.target.closest('.row');
      if (!row) return;
      var item = state[kind].filter(function (x) { return x.id === row.dataset.id; })[0];
      if (!item) return;
      if (e.target.classList.contains('r-name')) item.name = e.target.value;
      else if (e.target.classList.contains('r-qty')) item.qty = num(e.target.value);
      else if (e.target.classList.contains('r-unit')) item.unit = e.target.value;
      else if (e.target.classList.contains('r-price')) item.price = num(e.target.value);
      updateRowSum(row, item);
      compute();
    });
    box.addEventListener('click', function (e) {
      var del = e.target.closest('.del');
      if (!del) return;
      var row = del.closest('.row');
      state[kind] = state[kind].filter(function (x) { return x.id !== row.dataset.id; });
      renderRows(kind);
      compute();
    });
  }

  // ── расчёт ──
  function sumList(list) {
    return list.reduce(function (s, it) { return s + num(it.qty) * num(it.price); }, 0);
  }

  function compute() {
    var matSum = sumList(state.materials);
    var workSum = sumList(state.work);
    var overPer = num(state.overQty) > 0 ? num(state.overMonthly) / num(state.overQty) : 0;
    var extra = num(state.extra);
    var base = matSum + workSum + overPer + extra;
    var defectExtra = base * num(state.defect) / 100;
    var cost = base + defectExtra;
    var markup = num(state.markup);
    var price = cost * (1 + markup / 100);
    var batch = Math.max(1, Math.round(num(state.batch)) || 1);
    var profit = (price - cost) * batch;
    var margin = price > 0 ? (price - cost) / price * 100 : 0;

    $('matSum').textContent = rub(matSum);
    $('workSum').textContent = rub(workSum);
    $('overSum').textContent = rub(overPer);

    $('costPer').textContent = rub(cost);
    $('costNote').textContent = 'включая материалы, работу, накладные и брак';
    $('pricePer').textContent = rub(price);
    $('priceBatch').textContent = rub(price * batch);
    $('profitBatch').textContent = rub(profit);

    var badge = $('marginBadge');
    badge.textContent = 'маржа ' + pct(margin);
    badge.className = 'margin ' + (margin >= 25 ? 'ok' : margin >= 12 ? 'low' : 'bad');
    $('profitBatch').style.color = profit < 0 ? '#fca5a5' : '#fff';

    // цена с НДС
    var vatLine = $('vatLine');
    if (state.vat) {
      vatLine.hidden = false;
      vatLine.textContent = 'Цена с НДС 20%: ' + rub(price * 1.2) + ' за шт — НДС уходит государству, это не ваша прибыль';
    } else {
      vatLine.hidden = true;
    }

    // структура
    var parts = [
      { label: 'Материалы', v: matSum, c: '#5eead4' },
      { label: 'Работа', v: workSum, c: '#93c5fd' },
      { label: 'Накладные', v: overPer, c: '#fcd34d' },
      { label: 'Прочее', v: extra, c: '#f9a8d4' },
      { label: 'Брак', v: defectExtra, c: '#fca5a5' }
    ];
    var barsBox = $('bars');
    barsBox.innerHTML = '';
    parts.forEach(function (p) {
      var share = cost > 0 ? Math.max(0, p.v / cost * 100) : 0;
      var bar = document.createElement('div');
      bar.className = 'bar';
      bar.innerHTML = '<span>' + p.label + '</span>' +
        '<span class="track"><span class="fill" style="background:' + p.c + '"></span></span>' +
        '<b>' + Math.round(share) + '%</b>';
      bar.querySelector('.fill').style.width = share.toFixed(1) + '%';
      bar.querySelector('b').style.textAlign = 'right';
      bar.querySelector('b').style.fontWeight = '600';
      bar.querySelector('b').style.color = '#fff';
      barsBox.appendChild(bar);
    });

    renderVerdict(cost, price, margin, batch);
    $('mbCost').textContent = rub(cost);
    $('mbPrice').textContent = rub(price);

    try { localStorage.setItem(STORE_STATE, JSON.stringify(state)); } catch (e) {}
    return { cost: cost, price: price, margin: margin, profit: profit, batch: batch,
             matSum: matSum, workSum: workSum, overPer: overPer, extra: extra, defectExtra: defectExtra };
  }

  // ── вердикт по цене заказчика ──
  function renderVerdict(cost, price, margin, batch) {
    var box = $('verdict');
    var cp = num(state.customerPrice);
    if (cp <= 0) {
      if (cost > 0 && margin < 12) {
        box.hidden = false;
        box.className = 'verdict warn';
        box.innerHTML = '<b>Наценка маленькая.</b> Маржа ' + pct(margin) +
          ' — при ошибке в расходе материал или брак съедят прибыль. Для маржи 20% нужно ' +
          rub(cost / 0.8) + ' за шт.';
      } else {
        box.hidden = true;
      }
      return;
    }
    var per = cp - cost;
    var total = per * batch;
    var m = cp > 0 ? per / cp * 100 : 0;
    var level, title;
    if (per <= 0) { level = 'bad'; title = 'Убыток'; }
    else if (m < 10) { level = 'low'; title = 'На грани'; }
    else if (m < 20) { level = 'warn'; title = 'Тонко'; }
    else { level = 'good'; title = 'Выгодно'; }

    var advice;
    if (per <= 0) {
      advice = 'Цена заказчика ниже себестоимости на ' + rub(-per) + ' за штуку. Чтобы выйти в ноль, нужно минимум ' + rub(cost) + '.';
    } else if (m < 20) {
      advice = 'Просите не меньше ' + rub(cost / 0.8) + ' за шт — это даст маржу 20%. Разница с ценой заказчика: ' + rub(cost / 0.8 - cp) + '.';
    } else {
      advice = 'Цена заказчика даёт нормальную маржу. Проверьте, входит ли доставка и брак — если нет, добавьте.';
    }
    box.hidden = false;
    box.className = 'verdict ' + (level === 'low' ? 'warn' : level);
    box.innerHTML = '<b>Цена заказчика ' + rub(cp) + '/шт — ' + title.toLowerCase() + '.</b><br>' +
      'Прибыль ' + rub(per) + ' со штуки, ' + rub(total) + ' с заказа. Маржа ' + pct(m) + '.<br>' + advice;
  }

  // ── элементы формы ──
  function syncForm() {
    $('batch').value = state.batch;
    $('overMonthly').value = state.overMonthly;
    $('overQty').value = state.overQty;
    $('extra').value = state.extra;
    $('defect').value = state.defect;
    $('markup').value = state.markup;
    $('markupNum').value = state.markup;
    $('markupLabel').textContent = state.markup + '%';
    $('vat').checked = !!state.vat;
    $('customerPrice').value = state.customerPrice;
  }

  $('batch').addEventListener('input', function (e) { state.batch = Math.max(1, Math.round(num(e.target.value)) || 1); compute(); });
  $('overMonthly').addEventListener('input', function (e) { state.overMonthly = num(e.target.value); compute(); });
  $('overQty').addEventListener('input', function (e) { state.overQty = Math.max(1, num(e.target.value)); compute(); });
  $('extra').addEventListener('input', function (e) { state.extra = num(e.target.value); compute(); });
  $('defect').addEventListener('input', function (e) { state.defect = Math.min(50, Math.max(0, num(e.target.value))); compute(); });
  $('markup').addEventListener('input', function (e) {
    state.markup = num(e.target.value);
    $('markupNum').value = state.markup;
    $('markupLabel').textContent = state.markup + '%';
    compute();
  });
  $('markupNum').addEventListener('input', function (e) {
    state.markup = Math.min(300, Math.max(0, num(e.target.value)));
    $('markup').value = state.markup;
    $('markupLabel').textContent = state.markup + '%';
    compute();
  });
  $('vat').addEventListener('change', function (e) { state.vat = e.target.checked; compute(); });
  $('customerPrice').addEventListener('input', function (e) { state.customerPrice = num(e.target.value); compute(); });

  // +10 / −10
  document.querySelectorAll('.step').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = parseInt(b.dataset.step, 10);
      state.batch = Math.max(1, Math.round(num($('batch').value)) + d);
      $('batch').value = state.batch;
      compute();
    });
  });

  // добавление строк
  $('btnAddMat').addEventListener('click', function () {
    state.materials.push({ id: uid(), name: '', qty: 1, unit: 'шт', price: 0 });
    renderRows('materials');
    compute();
  });
  $('btnAddWork').addEventListener('click', function () {
    state.work.push({ id: uid(), name: '', qty: 0, unit: 'ч', price: 0 });
    renderRows('work');
    compute();
  });
  $('btnPresetMat').addEventListener('click', function () {
    state.materials = withIds(PRESET_MATERIALS);
    renderRows('materials');
    compute();
    toast('Подставил типовые материалы — поправьте цены под свои');
  });
  $('btnPresetWork').addEventListener('click', function () {
    state.work = withIds(PRESET_WORK);
    renderRows('work');
    compute();
    toast('Подставил типовые операции — поправьте часы и ставки');
  });

  // ── сохранения ──
  function getSaved() {
    try { return JSON.parse(localStorage.getItem(STORE_SAVED) || '[]'); } catch (e) { return []; }
  }
  function setSaved(list) {
    try { localStorage.setItem(STORE_SAVED, JSON.stringify(list)); } catch (e) {}
  }

  $('btnSave').addEventListener('click', function () {
    var def = 'Заказ ' + state.batch + ' шт';
    var name = window.prompt('Как назвать расчёт?', def);
    if (name === null) return;
    name = name.trim() || def;
    var list = getSaved();
    list.unshift({ id: uid(), name: name, ts: Date.now(), state: clone(state) });
    setSaved(list.slice(0, 30));
    toast('Сохранил: ' + name);
  });

  function renderSaved() {
    var list = getSaved();
    var box = $('savedList');
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = '<p class="empty">Пока ничего не сохранено.<br>Нажмите «Сохранить» — расчёт останется на этом устройстве.</p>';
      return;
    }
    list.forEach(function (s) {
      var item = document.createElement('div');
      item.className = 'saved-item';
      var d = new Date(s.ts);
      var when = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' +
                 d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      item.innerHTML = '<div class="meta"><b></b><span>' + when + '</span></div>' +
        '<button class="btn small" type="button" data-act="open">Открыть</button>' +
        '<button class="btn small" type="button" data-act="del">Удалить</button>';
      item.querySelector('b').textContent = s.name;
      item.querySelector('[data-act="open"]').addEventListener('click', function () {
        state = s.state;
        if (!Array.isArray(state.work)) state.work = withIds(PRESET_WORK);
        renderRows('materials'); renderRows('work'); syncForm(); compute();
        closeModal();
        toast('Открыл: ' + s.name);
      });
      item.querySelector('[data-act="del"]').addEventListener('click', function () {
        setSaved(getSaved().filter(function (x) { return x.id !== s.id; }));
        renderSaved();
      });
      box.appendChild(item);
    });
  }

  function openModal() { $('modal').hidden = false; renderSaved(); }
  function closeModal() { $('modal').hidden = true; }
  $('btnList').addEventListener('click', openModal);
  $('modalClose').addEventListener('click', closeModal);
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });

  // ── экспорт ──
  $('btnPrint').addEventListener('click', function () { window.print(); });

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  $('btnCsv').addEventListener('click', function () {
    var r = compute();
    var rows = [];
    rows.push(['Расчёт себестоимости подлокотника']);
    rows.push(['Дата', new Date().toLocaleDateString('ru-RU')]);
    rows.push(['Штук в заказе', r.batch]);
    rows.push([]);
    rows.push(['МАТЕРИАЛЫ', 'Расход', 'Ед.', 'Цена за ед., ₽', 'Сумма на 1 шт, ₽']);
    state.materials.forEach(function (it) {
      rows.push([it.name, it.qty, it.unit, it.price, round2(num(it.qty) * num(it.price))]);
    });
    rows.push(['Итого материалы', '', '', '', round2(r.matSum)]);
    rows.push([]);
    rows.push(['РАБОТА', 'Часы', 'Ед.', 'Ставка, ₽/час', 'Сумма на 1 шт, ₽']);
    state.work.forEach(function (it) {
      rows.push([it.name, it.qty, it.unit, it.price, round2(num(it.qty) * num(it.price))]);
    });
    rows.push(['Итого работа', '', '', '', round2(r.workSum)]);
    rows.push([]);
    rows.push(['НАКЛАДНЫЕ', 'Значение']);
    rows.push(['Накладные за месяц, ₽', round2(num(state.overMonthly))]);
    rows.push(['Изделий в месяц, шт', round2(num(state.overQty))]);
    rows.push(['Накладные на 1 шт, ₽', round2(r.overPer)]);
    rows.push(['Прочее на 1 шт, ₽', round2(r.extra)]);
    rows.push(['Брак и потери, %', round2(num(state.defect))]);
    rows.push(['Брак на 1 шт, ₽', round2(r.defectExtra)]);
    rows.push([]);
    rows.push(['ИТОГ', 'Значение']);
    rows.push(['Себестоимость 1 шт, ₽', round2(r.cost)]);
    rows.push(['Наценка, %', round2(num(state.markup))]);
    rows.push(['Цена 1 шт, ₽', round2(r.price)]);
    rows.push(['Цена с НДС 20%, ₽', round2(r.price * 1.2)]);
    rows.push(['Цена за весь заказ, ₽', round2(r.price * r.batch)]);
    rows.push(['Прибыль с заказа, ₽', round2(r.profit)]);
    rows.push(['Маржа, %', round2(r.margin)]);
    if (num(state.customerPrice) > 0) {
      rows.push([]);
      rows.push(['ЦЕНА ЗАКАЗЧИКА', 'Значение']);
      rows.push(['Цена заказчика, ₽/шт', round2(num(state.customerPrice))]);
      rows.push(['Прибыль со штуки, ₽', round2(num(state.customerPrice) - r.cost)]);
      rows.push(['Прибыль с заказа, ₽', round2((num(state.customerPrice) - r.cost) * r.batch)]);
    }
    var csv = '\uFEFF' + rows.map(function (row) {
      return row.map(csvCell).join(';');
    }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    var d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'sebestoimost-' + d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast('Файл скачан — откройте его в Excel');
  });

  // ── мелочи ──
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  $('mbJump').addEventListener('click', function () {
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // ── старт ──
  bindRows(matBox, 'materials');
  bindRows(workBox, 'work');
  renderRows('materials');
  renderRows('work');
  syncForm();
  compute();
})();
