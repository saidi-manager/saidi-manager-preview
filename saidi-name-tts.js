/* saidi-name-tts.js — نطق اسم الهداف وقت الجون بصوت الجهاز العربي
   نسخة ٢: الجون جملة واحدة بصوت واحد — «جون! [الاسم]! الدقيقة [د]»
   وبتسكّت كليب الجون الثابت في اللحظة دي لو اتبعتلها العنصر.

   يتضاف بعد index.html زي saidi-audio-comm.js. مش بيعتمد على أي مكتبة.
   لو الجهاز مفيهوش صوت عربي: كل الدوال بترجع false، والكود بيرجع للكليب الثابت. */
(function (global) {
  'use strict';

  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function arDigits(s) {
    return String(s == null ? '' : s)
      .replace(/\+/g, ' زائد ')
      .replace(/[0-9]/g, function (d) { return AR[+d]; });
  }

  var supported = typeof global.speechSynthesis !== 'undefined' &&
                  typeof global.SpeechSynthesisUtterance !== 'undefined';
  var picked = false, voice = null, primed = false, lastGoalAt = 0;

  function score(v) {
    var l = String((v && v.lang) || '').toLowerCase().replace('_', '-');
    if (l === 'ar-eg') return 100;
    if (l.indexOf('ar-sa') === 0) return 60;
    if (l.indexOf('ar-') === 0) return 50;
    if (l === 'ar') return 40;
    return 0;
  }

  function choose() {
    if (!supported) return null;
    var list = [];
    try { list = global.speechSynthesis.getVoices() || []; } catch (e) { return null; }
    var best = null, bs = 0;
    for (var i = 0; i < list.length; i++) {
      var s = score(list[i]);
      if (s > bs) { bs = s; best = list[i]; }
    }
    return bs >= 40 ? best : null;
  }

  function ensure() {
    if (picked) return voice;
    voice = choose();
    if (voice) picked = true;
    return voice;
  }

  if (supported) {
    try {
      global.speechSynthesis.addEventListener('voiceschanged', function () { picked = false; ensure(); });
    } catch (e) {}
    ensure();
  }

  /* لازم تتنادى مرة واحدة من لمسة اللاعب (زرار «ابدأ الماتش») عشان المحرك يسخن
     على أندرويد، وإلا أول جملة بتتأخر أو ما بتطلعش. */
  function prime() {
    if (!supported || primed) return false;
    try {
      var u = new global.SpeechSynthesisUtterance(' ');
      u.volume = 0; u.rate = 2;
      global.speechSynthesis.speak(u);
      primed = true;
      return true;
    } catch (e) { return false; }
  }

  function speak(text, opts) {
    if (!supported || !text) return false;
    var v = ensure();
    if (!v) return false;
    try {
      var u = new global.SpeechSynthesisUtterance(String(text));
      u.voice = v;
      u.lang = v.lang || 'ar-EG';
      u.rate = (opts && opts.rate) || 1.1;
      u.pitch = (opts && opts.pitch) || 0.8;
      u.volume = (opts && opts.volume) || 1;
      global.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }

  function stopClip(a) {
    try {
      if (a) { a.pause(); a.currentTime = 0; }
    } catch (e) {}
  }

  /* صياغات صعيدية قصيرة، كلها كلمات عادية الصوت بينطقها صح.
     بيتاخد واحد عشوائي كل جون عشان ميتكررش بنفس النغمة. */
  var LINES = [
    'جون! {n}! الدقيقة {m}',
    'جون يا ولاد! {n}! الدقيقة {m}',
    '{n} جوه الشباك! جون! الدقيقة {m}',
    'جون! {n}! يا ولد، الدقيقة {m}'
  ];
  var PEN_LINES = [
    'جون! {n}! من ضربة جزاء! الدقيقة {m}',
    'جون! {n}! من النقطة! الدقيقة {m}'
  ];

  function fill(tpl, ev) {
    var min = (ev.t != null && ev.t !== '') ? ev.t : ev.min;
    return String(tpl)
      .replace('{n}', String(ev.scorer))
      .replace('{m}', arDigits(min));
  }

  function goalText(ev) {
    if (!ev || !ev.scorer) return '';
    var pool = ev.pen ? PEN_LINES : LINES;
    var tpl = pool[Math.floor(Math.random() * pool.length)];
    var out = fill(tpl, ev);
    if (!ev.pen && ev.assist && Math.random() < 0.5) out += ' صنعها ' + String(ev.assist) + '!';
    return out;
  }

  /* الجون: جملة واحدة بصوت واحد.
     opts.clip = عنصر الأوديو الشغال (re.current) — بيتوقف قبل الكلام. */
  function goal(ev, opts) {
    if (!supported) return false;
    var now = Date.now();
    if (now - lastGoalAt < 2500) return false;   // حماية من تكرار نفس الجون (مسار الفار)
    var t = goalText(ev);
    if (!t) return false;
    if (opts && opts.clip) stopClip(opts.clip);
    var ok = speak(t, { rate: 1.12, pitch: 0.8 });
    if (ok) lastGoalAt = now;
    return ok;
  }

  /* جملة اختيارية للحارس في التصدي: محتاجة اسم الحارس في حدث الحفظ. */
  function saveText(keeper) {
    if (!keeper) return '';
    return 'تصدية! ' + String(keeper) + '!';
  }

  function cancel() {
    try { if (supported) global.speechSynthesis.cancel(); } catch (e) {}
  }

  global.SaidiNameVoice = {
    available: function () { return !!ensure(); },
    prime: prime,
    speak: speak,
    goal: goal,
    goalText: goalText,
    saveText: saveText,
    cancel: cancel,
    lines: LINES
  };
})(window);
