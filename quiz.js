// Without JavaScript all questions, answers and words are on the page. This script is small and not deferred,
// so the CSS for `.js` hides what the quiz does not need yet before the first paint.
const root = document.documentElement;
root.classList.add("js");

// The reader's choice for the translation under the questions, and the place to return to after a language switch.
const help = storage("knm-help");
const places = storage("knm-place");
if (help.load() === "off") root.classList.add("help-off");
const saved = places.load();
if (saved) places.save(null);
const place = saved && saved.to === location.pathname ? saved : null;
// Until the first click nothing may scroll away from a restored place.
let still = Boolean(place);
if (place) {
  root.classList.add("placing");
  addEventListener("click", () => { still = false; }, { capture: true, once: true });
}

// The bar that stays at the top of the screen and covers what is under it.
const barHeight = () => document.querySelector(".top")?.offsetHeight ?? 0;

// Inside a question the same parts exist in every language, so a place there is the question's id, a selector and a number.
const PARTS = [".options > li", ".feedback", ".brief", ".next", ".full", ".glosses"];

// The element that marks the reader's place. Ids are the same in every language. At the top of a page there is nothing to keep.
function findAnchor() {
  const top = element => element.getBoundingClientRect().top;
  const edge = barHeight() - 1;
  const shown = element => element.getClientRects().length > 0 && !element.parentElement.closest("details:not([open])");
  const begins = element => shown(element) && top(element) >= edge && top(element) < innerHeight;
  const active = document.querySelector(".quiz .q.now, .trial .q, .flash");
  if (active && shown(active)) {
    if (begins(active) && (scrollY || active.matches(".busy, .q.now:not(:first-of-type)") || active.querySelector("[aria-pressed=true]"))) return { element: active, id: active.id };
    for (const part of PARTS) {
      const number = [...active.querySelectorAll(part)].findIndex(begins);
      if (number >= 0) return { element: active.querySelectorAll(part)[number], id: active.id, part, number };
    }
  }
  if (!scrollY) return null;
  const visible = [...document.querySelectorAll("main [id]")].filter(shown);
  const element = visible.find(begins) ?? visible.findLast(item => top(item) < edge);
  return element && { element, id: element.id };
}

// The optional blocks in the order of the page. The answer of a question is not one: it follows from the progress.
const blocks = () => [...document.querySelectorAll("main details:not(.reveal)")];

function restore({ id, part, number, top, open }) {
  const all = blocks();
  if (open?.length === all.length) all.forEach((block, index) => { block.open = open[index]; });
  const parent = document.getElementById(id);
  const anchor = part ? parent?.querySelectorAll(part)[number] : parent;
  if (!anchor) return;
  const closed = anchor.parentElement.closest("details:not([open])");
  if (closed) closed.open = true;
  const distance = () => anchor.getBoundingClientRect().top - top;
  const align = () => {
    for (const animation of document.getAnimations()) animation.finish();
    if (Math.abs(distance()) >= 1) scrollBy({ top: distance(), behavior: "instant" });
  };
  align();
  // The text around the question can be shorter in this language. A page cannot scroll past its ends, so make up the difference.
  const box = anchor.closest(".quiz, .words");
  if (box && distance() < -1) box.style.paddingTop = `${-distance()}px`;
  if (distance() > 1) document.body.style.paddingBottom = `${distance()}px`;
  align();
  // Once more when everything has loaded, unless the reader has moved on.
  const at = scrollY;
  addEventListener("load", () => { if (still && Math.abs(scrollY - at) < 1) align(); });
}

// Scrolls just enough to show the first of `ends` that fits on the screen together with the top of `start`.
// `start` itself never leaves the screen.
function reveal(start, ends) {
  if (still) return;
  const gap = 12;
  const top = start.getBoundingClientRect().top - gap - barHeight();
  const bottoms = ends.map(element => element.getBoundingClientRect().bottom + gap);
  const bottom = bottoms.find(value => value - top <= innerHeight) ?? bottoms.at(-1);
  const distance = Math.min(top, Math.max(0, bottom - innerHeight));
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (distance) scrollBy({ top: distance, behavior: smooth ? "smooth" : "auto" });
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  if (tag === "button") node.type = "button";
  return node;
}

// Dutch text keeps its own direction on an Arabic page.
const dutch = node => Object.assign(node, { lang: "nl", dir: "ltr" });

// The contents of an element with its markup: on an Arabic page the Latin names are in <bdi>.
const contents = node => [...node.cloneNode(true).childNodes];

// A copy of one of the buddy states in the page's <template>. Decorative: the text says the same.
const buddy = state => document.querySelector("#buddies").content.querySelector(`[data-buddy=${state}]`).cloneNode(true);

// The progress of one quiz. `picks` has the latest choice per question, by question and option id, so it is the same in
// every language. `round` has the questions being asked now: all of them, or only the mistakes. No DOM in here.
function createAttempt(questions, saved) {
  const ids = questions.map(question => question.id);
  const answers = new Map(questions.map(question => [question.id, question.answer]));
  const fresh = () => ({ picks: {}, round: [...ids], first: null, now: ids[0], done: false });
  let state = fresh();
  const answered = id => Object.hasOwn(state.picks, id);

  if (saved?.picks && Array.isArray(saved.round)) {
    for (const { id, options } of questions) if (options.includes(saved.picks[id])) state.picks[id] = saved.picks[id];
    const round = ids.filter(id => saved.round.includes(id));
    if (round.length && ids.every(id => answered(id) || round.includes(id))) state.round = round;
    if (Number.isInteger(saved.first)) state.first = saved.first;
    state.now = state.round.includes(saved.now) ? saved.now : state.round[0];
    state.done = saved.done === true && ids.every(answered);
  }

  return {
    get state() { return state; },
    answered,
    correct: id => state.picks[id] === answers.get(id),
    score: (list = ids) => list.filter(id => state.picks[id] === answers.get(id)).length,
    missed: () => ids.filter(id => answered(id) && state.picks[id] !== answers.get(id)),
    // The next question without an answer. It wraps around, so questions before a deep link are asked too.
    next() {
      const from = state.round.indexOf(state.now) + 1;
      return [...state.round.slice(from), ...state.round.slice(0, from)].find(id => !answered(id));
    },
    open(id) { if (state.round.includes(id)) state.now = id; },
    pick(option) { if (!answered(state.now)) state.picks[state.now] = option; },
    finish() {
      state.done = true;
      state.first ??= this.score();
    },
    retry() {
      const round = this.missed();
      for (const id of round) delete state.picks[id];
      Object.assign(state, { round, now: round[0], done: false });
    },
    restart() { state = fresh(); },
  };
}

// The progress of one card set: first all words, then the ones without a rating until each has one, then one round of uncertain words.
function createDeck(count, saved) {
  const all = Array.from({ length: count }, (_, index) => index);
  const fresh = () => ({ marks: all.map(() => ""), round: "all", queue: all, at: 0 });
  const marked = mark => all.filter(index => state.marks[index] === mark);
  let state = fresh();
  if (saved?.marks?.length === count && ["all", "skipped", "again", "done"].includes(saved.round)
    && saved.marks.every(mark => ["", "skipped", "known", "again"].includes(mark)) && saved.queue?.every(index => all.includes(index)) && (saved.round === "done" || saved.queue[saved.at] !== undefined)) state = saved;

  const begin = (round, queue) => Object.assign(state, { round, queue, at: 0 });
  const forward = () => {
    if (state.at < state.queue.length - 1) return void (state.at += 1);
    const skipped = marked("skipped");
    const again = marked("again");
    if (skipped.length) begin("skipped", skipped);
    else if (again.length && state.round !== "again") begin("again", again);
    else begin("done", []);
  };
  return {
    get state() { return state; },
    get card() { return state.queue[state.at]; },
    // The only word without a rating: skipping it would show the same card again.
    get last() { return state.round === "skipped" && state.queue.length === 1; },
    count: mark => marked(mark).length,
    rate(mark) { state.marks[this.card] = mark; forward(); },
    // An earlier rating stays. Looking at the back is not a rating.
    skip() { state.marks[this.card] ||= "skipped"; forward(); },
    back() { if (state.at) state.at -= 1; },
    practise() { begin("again", marked("again")); },
    restart() { state = fresh(); },
  };
}

// Progress lives in sessionStorage: only in this tab, and gone when it closes. Without storage everything still works.
function storage(key) {
  return {
    load() {
      try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
    },
    save(state) {
      try { sessionStorage.setItem(key, JSON.stringify(state)); } catch { /* blocked or full */ }
    },
  };
}

// The first of the reader's browser languages that the site has. "tr-TR" counts as "tr".
function preferredLanguage(wanted, available) {
  return wanted.map(tag => tag.toLowerCase().split("-")[0]).find(code => available.includes(code));
}

// When the page is not in the browser's language, puts that language first in the menu and its name on the button.
// Only reads navigator.languages: nothing is stored or sent.
function suggestLanguage(menu) {
  const items = [...menu.querySelectorAll("li")];
  const codes = items.map(item => item.querySelector("a.lang")?.lang ?? root.lang);
  const code = preferredLanguage(navigator.languages ?? [navigator.language], codes);
  if (!code) return;
  const item = items[codes.indexOf(code)];
  const link = item.querySelector("a.lang");
  if (!link) return;
  const name = link.textContent;
  const inOwnLanguage = node => Object.assign(node, { lang: code, dir: link.dir || "ltr" });
  const own = text => inOwnLanguage(element("bdi", "", text));
  // "Suggested" is in the suggested language, not in that of the page: it is for visitors who cannot read the page.
  link.append(inOwnLanguage(element("small", "", item.dataset.suggested)));
  item.parentElement.prepend(item);
  // The button shows "NL · Türkçe"; a screen reader hears the names of both languages.
  const button = menu.querySelector("summary");
  const current = button.lastChild;
  const [before, after] = menu.dataset.also.split("{name}");
  const spoken = element("span", "vh");
  spoken.append(`${current.textContent}. ${before}`, own(name), after);
  const hint = element("span", "hint");
  hint.setAttribute("aria-hidden", "true");
  hint.dataset.to = code;
  hint.append(element("span", "from", `${root.lang.toUpperCase()} ·`), own(name));
  current.replaceWith(spoken, hint);
}

// True after a language switch, a reload or the back button. Only then does a finished set open with its result.
function returning() {
  const from = document.referrer.split("#")[0];
  return Boolean(place) || [...document.querySelectorAll("a.lang")].some(link => link.href.split("#")[0] === from) || performance.getEntriesByType("navigation")[0]?.type !== "navigate";
}

// One step per question or card. Decorative: the number and the score are also there as text.
function steps() {
  const bar = element("div", "steps");
  bar.setAttribute("aria-hidden", "true");
  return { bar, paint: classes => bar.replaceChildren(...classes.map(name => element("span", name))) };
}

function focus(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
}

// Makes the answers of one question selectable. The button is the letter and covers the whole row (style.css); the answer is
// text next to it, so a long one wraps like other text, and the button takes its name from it. In a quiz the first choice counts; a single question can be tried again.
function selectable(card, how, onAnswer, number = 0) {
  const answer = Number(card.dataset.answer);
  const list = card.querySelector(".options");
  const details = card.querySelector(".reveal");
  const brief = details.querySelector(".brief");
  const feedback = element("p", "feedback");
  feedback.setAttribute("role", "status");
  details.before(feedback);
  list.classList.add("tap");

  const rows = [...list.children];
  const buttons = rows.map((item, index) => {
    const button = element("button", "letter", String.fromCharCode(65 + index));
    const label = element("span", "");
    const mark = element("span", "mark");
    label.append(...item.childNodes);
    mark.setAttribute("aria-hidden", "true");
    button.id = `${card.id}-${index}`;
    label.id = `${button.id}-text`;
    button.setAttribute("aria-labelledby", `${button.id} ${label.id}`);
    button.append(mark);
    button.addEventListener("click", () => choose(index));
    item.className = "option";
    item.append(button, label);
    return button;
  });

  let picked = null;
  const paint = () => buttons.forEach((button, index) => {
    const right = picked !== null && index === answer;
    button.setAttribute("aria-pressed", String(index === picked));
    if (onAnswer) button.setAttribute("aria-disabled", String(picked !== null));
    rows[index].classList.toggle("right", right);
    rows[index].classList.toggle("wrong", index === picked && !right);
    rows[index].classList.toggle("closed", Boolean(onAnswer) && picked !== null);
  });
  const show = () => reveal(picked === null ? details : rows[picked], [card, details, card.querySelector(".next"), brief, feedback].filter(Boolean));
  const choose = index => {
    if (onAnswer && picked !== null) return;
    picked = index;
    paint();
    const praise = how.dataset.right.split("|");
    feedback.classList.toggle("success", index === answer);
    feedback.replaceChildren(buddy(index === answer ? "cheer" : "hmm"), index === answer ? praise[number % praise.length]
      : fill(how.dataset.wrong, { letter: String.fromCharCode(65 + answer) }));
    onAnswer?.(index);
    if (details.open) show();
    details.open = true;
  };
  const reset = () => {
    picked = null;
    paint();
    feedback.textContent = "";
    for (const open of card.querySelectorAll("details[open]")) open.open = false;
  };

  paint();
  details.addEventListener("toggle", () => details.open ? show() : reset());
  return { choose, reset };
}

// Shows one question at a time, then a result card with the mistakes to review and try again.
function quiz(section, how) {
  const labels = section.dataset;
  const cards = new Map([...section.querySelectorAll("article.q")].map((card, number) => {
    const options = [...card.querySelectorAll(".options > li")];
    return [card.id, {
      card, number, num: card.querySelector(".num"), count: card.querySelector(".num").textContent, title: card.querySelector("h3"), note: card.querySelector(".head ~ .abbreviations"),
      options: options.map(item => item.dataset.option), texts: options.map(item => (item.querySelector("[lang=nl]") ?? item).textContent),
      answer: Number(card.dataset.answer), brief: card.querySelector(".brief"),
    }];
  }));
  const store = storage(labels.store);
  const attempt = createAttempt([...cards].map(([id, { options, answer }]) => ({ id, options, answer: options[answer] })), store.load());
  const save = () => store.save(attempt.state);

  const result = document.querySelector(".result");
  const upnext = result.querySelector(".upnext");
  const score = element("p", "score");
  const next = element("button", "button solid next");
  const outcome = element("h2", "outcome");
  const first = element("p", "first");
  const message = element("p", "message");
  const review = element("details", "disclosure review");
  const reviewTitle = element("summary", "");
  const mistakes = element("ol", "");
  const retry = element("button", "button solid retry");
  const again = element("button", "button plain", labels.restart);
  const { bar, paint } = steps();

  const progress = () => {
    const { round, now, done } = attempt.state;
    paint((done ? [...cards.keys()] : round).map(id => attempt.answered(id) ? (attempt.correct(id) ? "right" : "wrong") : id === now ? "now" : ""));
    score.textContent = fill(labels.score, { n: attempt.score(round) });
    next.textContent = attempt.next() ? labels.next : labels.finish;
    next.hidden = !attempt.answered(now);
  };
  for (const [id, item] of cards) {
    item.control = selectable(item.card, how, index => {
      attempt.pick(item.options[index]);
      progress();
      save();
    }, item.number);
  }

  const open = id => {
    attempt.open(id);
    const { round, now, picks } = attempt.state;
    const { card, num, count, options, control } = cards.get(now);
    for (const item of cards.values()) item.card.classList.toggle("now", item.card === card);
    num.textContent = round.length < cards.size ? fill(labels.retryof, { n: round.indexOf(now) + 1, total: round.length }) : count;
    num.after(score);
    card.querySelector(".head").after(bar);
    // Before the optional reading, so that it is always near the answer.
    card.querySelector(".source").after(next);
    // The instruction is only for the first question.
    how.hidden = now !== [...cards.keys()][0];
    section.style.paddingTop = document.body.style.paddingBottom = "";
    section.classList.remove("finished");
    result.classList.remove("done");
    if (attempt.answered(now)) control.choose(options.indexOf(picks[now]));
    progress();
    save();
  };
  const go = () => {
    const { card, title, num, note } = cards.get(attempt.state.now);
    title.setAttribute("aria-describedby", [num.id, note?.id].filter(Boolean).join(" "));
    focus(title);
    card.scrollIntoView({ block: "nearest" });
  };

  const mistake = id => {
    const { title, texts, options, answer, brief } = cards.get(id);
    const line = (name, label, index) => {
      const row = element("p", name);
      const value = element("span", "", texts[index]);
      dutch(value);
      row.append(element("strong", "", `${label}: ${String.fromCharCode(65 + index)}.`), " ", value);
      return row;
    };
    const question = element("p", "asked", title.textContent);
    dutch(question);
    const item = element("li", "");
    const why = element("p", "");
    why.append(...contents(brief));
    item.append(question, line("yours", labels.yours, options.indexOf(attempt.state.picks[id])), line("correction", labels.correct, answer), why);
    return item;
  };
  const showResult = () => {
    attempt.finish();
    save();
    const total = cards.size;
    const n = attempt.score();
    const missed = attempt.missed();
    const retried = attempt.state.round.length < total || attempt.state.first !== n;
    const level = n === total ? "perfect" : n >= total * 0.7 ? "good" : "keep";
    const plural = (one, many) => missed.length === 1 ? one : fill(many, { n: missed.length });
    section.classList.add("finished");
    result.classList.add("done");
    progress();
    outcome.textContent = fill(retried ? labels.improved : labels.result, { n, total });
    first.textContent = retried ? fill(labels.first, { n: attempt.state.first, total }) : "";
    message.textContent = labels[level];
    reviewTitle.textContent = plural(labels.reviewone, labels.review);
    retry.textContent = plural(labels.retryone, labels.retry);
    mistakes.replaceChildren(...missed.map(mistake));
    review.open = false;
    review.hidden = retry.hidden = !missed.length;
    upnext.hidden = missed.length > 0;
    result.querySelector(".buddy").replaceWith(buddy(level === "keep" ? "greet" : "celebrate"));
    outcome.after(bar);
    focus(outcome);
    result.scrollIntoView({ block: result.offsetHeight > innerHeight ? "start" : "center" });
  };
  const replay = () => {
    for (const [id, { control }] of cards) if (!attempt.answered(id)) control.reset();
    open(attempt.state.now);
    go();
  };

  next.addEventListener("click", () => {
    const id = attempt.next();
    if (!id) return showResult();
    open(id);
    go();
  });
  retry.addEventListener("click", () => {
    attempt.retry();
    replay();
  });
  again.addEventListener("click", () => {
    attempt.restart();
    replay();
  });

  first.id = "first";
  message.id = "message";
  outcome.setAttribute("aria-describedby", "first message");
  review.append(reviewTitle, mistakes);
  upnext.before(outcome, first, message, review, retry);
  upnext.after(again);
  section.classList.add("on");

  const back = returning();
  if (attempt.state.done && back) return showResult();
  if (attempt.state.done) attempt.restart();
  // A link to one question starts there, unless the reader comes back to a quiz in progress.
  const linked = location.hash.slice(1);
  const resumed = back && Object.keys(attempt.state.picks).length;
  open(!resumed && cards.has(linked) ? linked : attempt.state.now);
  if (linked || resumed) reveal(cards.get(attempt.state.now).card, [cards.get(attempt.state.now).card]);
}

// Turns the word list into flashcards: Dutch on the front, the translation and the meaning on the back.
function flashcards(section) {
  const labels = section.dataset;
  const list = section.querySelector(".list");
  const words = [...list.querySelectorAll(".terms > div")].map(row => [row.querySelector("dt").textContent, row.querySelector("dd").textContent, row.querySelector(".meaning")]);
  const store = storage(labels.store);
  const deck = createDeck(words.length, store.load());
  const wasOpen = Boolean(place) && deck.state.open === true;
  const box = element("div", "flash");
  const head = element("div", "cardhead");
  const count = element("p", "num");
  const back = element("button", "back", labels.back);
  const card = element("button", "card");
  const front = element("span", "front");
  const translation = element("span", "translation");
  const meaning = element("span", "meaning");
  const hint = element("span", "hint", labels.flip);
  const controls = element("div", "controls");
  const skip = element("button", "button plain skipcard");
  const again = element("button", "button plain", labels.again);
  const known = element("button", "button solid", labels.known);
  const spoken = element("p", "vh");
  const done = element("div", "card finish");
  const title = element("p", "front");
  const tally = element("p", "tally");
  const practise = element("button", "button solid", labels.practise);
  const restart = element("button", "button plain", labels.restart);
  const { bar, paint } = steps();
  dutch(front);
  // The language of the translation: English on a Dutch page, and otherwise the language of the page.
  const { lang } = list.querySelector(".terms dd");
  translation.lang = lang;
  spoken.setAttribute("role", "status");

  // "de BRP (Basisregistratie Personen)": the part in brackets gets its own line.
  const face = (node, text) => {
    const [, main, extra] = text.match(/^(.+?) (\(.+\))$/) ?? [, text];
    node.replaceChildren(main, ...extra ? [element("span", "extra", extra)] : []);
    node.classList.toggle("long", main.split(/\s+/).some(word => word.length > 16));
  };
  // One side of a card: the word, or the word with its translation and meaning.
  const draw = (node, [dutch, english, explanation], open) => {
    const [front, translation, meaning, hint] = node.children;
    node.classList.toggle("open", open);
    face(front, dutch);
    face(translation, open ? english : "");
    meaning.replaceChildren(...open ? contents(explanation) : []);
    hint.hidden = open;
  };
  // Every card gets the height of the tallest side in this set, so the buttons below it never move.
  const level = () => {
    const copies = element("div", "sizer");
    copies.append(...words.flatMap(word => [false, true].map(open => {
      const copy = card.cloneNode(true);
      copy.removeAttribute("aria-describedby");
      draw(copy, word, open);
      return copy;
    })));
    box.append(copies);
    const height = Math.max(...[...copies.children].map(copy => Math.ceil(copy.getBoundingClientRect().height)));
    copies.remove();
    box.style.setProperty("--face", `${height}px`);
  };
  // On a narrow phone the tallest card pushes the buttons below it off the first screen, so "Skip" goes above the card.
  // There is no room for "Back" next to it: that takes the free row below the card.
  const narrow = matchMedia("(max-width: 24rem)");
  const seat = () => {
    (narrow.matches ? head : controls).prepend(skip);
    (narrow.matches && !deck.state.open ? controls : head).append(back);
    head.prepend(count);
  };
  narrow.addEventListener("change", seat);
  const progress = () => paint(deck.state.marks.map((mark, index) => index === deck.card ? "now" : mark === "skipped" ? "skipped" : mark ? "right" : ""));
  const turn = open => {
    const [, english, explanation] = words[deck.card];
    draw(card, words[deck.card], open);
    card.setAttribute("aria-expanded", String(open));
    spoken.replaceChildren(...open ? [element("span", "", `${english}. `), explanation.textContent] : []);
    if (open) spoken.firstChild.lang = lang;
    skip.hidden = open;
    again.hidden = known.hidden = !open;
    skip.textContent = deck.last ? labels.reveal : ["", "skipped"].includes(deck.state.marks[deck.card]) ? labels.skip : labels.next;
    deck.state.open = open;
    seat();
    box.classList.toggle("busy", open || deck.state.at > 0 || deck.state.round !== "all");
    store.save(deck.state);
  };
  const show = () => {
    const { round, queue, at, marks } = deck.state;
    const finished = round === "done";
    progress();
    head.hidden = card.hidden = controls.hidden = finished;
    done.hidden = !finished;
    if (finished) {
      title.textContent = fill(labels.done, { total: words.length });
      tally.textContent = fill(labels.tally, { known: marks.filter(mark => mark === "known").length, again: deck.count("again") });
      practise.hidden = !deck.count("again");
      return store.save(deck.state);
    }
    count.textContent = fill(labels[round === "again" ? "retry" : round], { n: at + 1, total: queue.length });
    back.hidden = !at;
    turn(false);
  };
  const move = action => () => {
    action();
    show();
    if (deck.state.round === "done") {
      focus(title);
      return reveal(bar, [done]);
    }
    card.focus({ preventScroll: true });
    reveal(head, [controls, card]);
  };
  const flip = () => {
    turn(!card.classList.contains("open"));
    reveal(head, [controls, card]);
  };
  card.addEventListener("click", flip);
  skip.addEventListener("click", () => {
    if (!deck.last) return move(() => deck.skip())();
    flip();
    card.focus({ preventScroll: true });
  });
  again.addEventListener("click", move(() => deck.rate("again")));
  known.addEventListener("click", move(() => deck.rate("known")));
  back.addEventListener("click", move(() => deck.back()));
  practise.addEventListener("click", move(() => deck.practise()));
  restart.addEventListener("click", move(() => deck.restart()));

  card.append(front, translation, meaning, hint);
  box.id = "cards";
  count.id = "card-number";
  card.setAttribute("aria-describedby", count.id);
  controls.append(again, known);
  done.append(buddy("celebrate"), title, tally, practise, restart);
  box.append(head, bar, card, controls, done, spoken);
  if (deck.state.round === "done" && !returning()) deck.restart();
  show();
  if (wasOpen && deck.state.round !== "done") turn(true);
  list.before(box);
  let width = 0;
  new ResizeObserver(() => {
    if (box.offsetWidth === width) return;
    width = box.offsetWidth;
    level();
  }).observe(box);
  level();
  list.open = false;
  section.classList.add("on");
}

// The graphic of a study note on the whole screen: first large enough to read, and the reader moves it around. One button shows
// the whole picture. Nothing on the page moves, and closing returns to the link. Without JavaScript the link opens the image.
function viewer(figure) {
  const image = figure.querySelector("img");
  const dialog = element("dialog", "viewer");
  const bar = element("div", "viewbar");
  const zoom = element("button", "button plain zoom");
  const close = element("button", "button plain", figure.dataset.close);
  const pan = element("div", "pan");
  const picture = new Image(image.width, image.height);
  let opener, at;
  const size = whole => {
    dialog.classList.toggle("whole", whole);
    zoom.textContent = whole ? figure.dataset.larger : figure.dataset.whole;
    pan.scrollTo(0, 0);
  };
  dialog.setAttribute("aria-label", document.querySelector("h1").textContent);
  picture.alt = image.alt;
  // The arrow keys move the picture when this box has the focus.
  pan.tabIndex = 0;
  pan.append(picture);
  bar.append(zoom, close);
  dialog.append(bar, pan);
  document.body.append(dialog);
  for (const link of figure.querySelectorAll("a")) link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !dialog.showModal) return;
    event.preventDefault();
    opener = link;
    at = scrollY;
    picture.src = link.href;
    dialog.showModal();
    size(false);
    pan.focus();
  });
  zoom.addEventListener("click", () => size(!dialog.classList.contains("whole")));
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    scrollTo({ top: at, behavior: "instant" });
    opener.focus({ preventScroll: true });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const how = document.querySelector(".how");
  const section = document.querySelector(".quiz");
  const words = document.querySelector(".words");
  if (how) how.textContent = how.dataset.tap;
  if (section) quiz(section, how);
  else for (const card of document.querySelectorAll("article.q")) selectable(card, how);
  if (words) flashcards(words);
  for (const figure of document.querySelectorAll("#picture")) viewer(figure);

  // On a wide screen there is room for the whole index.
  if (matchMedia("(min-width:60rem)").matches) for (const index of document.querySelectorAll(".az")) index.open = true;

  // A page from the back/forward cache has old progress: load it again with the stored one.
  if (section || words) addEventListener("pageshow", event => { if (event.persisted) location.reload(); });

  // A link to a question in the FAQ or to a word opens its answer or the word list.
  const openLinked = () => {
    const target = document.getElementById(location.hash.slice(1));
    const closed = target?.closest("details:not([open])");
    if (!closed) return;
    closed.open = true;
    target.scrollIntoView();
  };
  openLinked();
  addEventListener("hashchange", openLinked);

  for (const button of document.querySelectorAll(".helpswitch")) {
    const paint = () => button.setAttribute("aria-checked", String(!root.classList.contains("help-off")));
    button.addEventListener("click", () => {
      help.save(root.classList.toggle("help-off") ? "off" : "on");
      paint();
    });
    paint();
  }

  // The language menu closes with a click next to it or with Escape.
  const menu = document.querySelector(".langs");
  if (menu) {
    suggestLanguage(menu);
    addEventListener("click", event => { if (!menu.contains(event.target)) menu.open = false; });
    menu.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !menu.open) return;
      menu.open = false;
      menu.firstElementChild.focus();
    });
  }

  for (const link of document.querySelectorAll("a.lang")) link.addEventListener("click", event => {
    // A new tab or window has its own storage.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const { element, ...anchor } = findAnchor() ?? {};
    // Also without an anchor: the other page then knows that this is a switch, even when the server sends no referrer.
    places.save({ to: link.pathname, ...(element && { ...anchor, top: element.getBoundingClientRect().top, open: blocks().map(block => block.open) }) });
  });
});

// In its own listener, so the page also appears if something above fails.
if (place) document.addEventListener("DOMContentLoaded", () => {
  restore(place);
  root.classList.remove("placing");
});
