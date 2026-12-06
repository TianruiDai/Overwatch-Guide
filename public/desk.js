const app = document.querySelector("#app");

const SLOTS = [
  ["teammate_positions", "队友现在在什么位置？"],
  ["threats", "对面的主要威胁是什么？"],
  ["own_skill_state", "你自己的关键技能现在是什么状态？"]
];

const state = {
  points: [],
  hero: "",
  map: "",
  facts: blankFacts(),
  turns: [],
  draft: "",
  busy: false,
  selectedId: "",
  sheet: false
};

function blankFacts() {
  return { situation: "", teammate_positions: "", threats: "", own_skill_state: "" };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function mapsOf(hero) {
  const counts = new Map();
  for (const point of state.points) {
    if (point.hero !== hero) continue;
    counts.set(point.map, (counts.get(point.map) || 0) + 1);
  }
  return [...counts.entries()].map(([map, count]) => ({ map, count }));
}

function visiblePoints() {
  return state.points.filter(point => point.hero === state.hero && point.map === state.map);
}

function firstMissing() {
  return SLOTS.find(([field]) => !state.facts[field].trim()) || null;
}

function placeholder() {
  if (!state.facts.situation.trim()) return "描述当前局面";
  const missing = firstMissing();
  return missing ? missing[1] : "补充局面";
}

function selectedPoint() {
  return state.points.find(point => point.id === state.selectedId) || null;
}

function notes(point) {
  const lines = [];
  if (point.status === "pending_review") lines.push("尚未人工验收，只作为种子库引用。");
  if (point.status === "low_quality") lines.push("已被标为低质量。");
  if (point.status === "pending_verification" || String(point.version_tag || "").includes("待验证")) {
    lines.push("版本待验证，检索权重已降低。回答使用了可能过时的信息。");
  }
  return lines;
}

function resetThread() {
  state.facts = blankFacts();
  state.turns = [];
  state.draft = "";
  state.sheet = false;
  const first = visiblePoints()[0];
  state.selectedId = first ? first.id : "";
}

function chooseHero(hero) {
  state.hero = hero;
  state.map = mapsOf(hero)[0]?.map || "";
  resetThread();
  draw();
}

function chooseMap(map) {
  state.map = map;
  resetThread();
  draw();
}

function detail(point) {
  const root = el("div", "detail");
  const head = el("div", "row");
  head.append(el("p", "time", point.timestamp), el("p", null, point.map));
  root.append(head, el("p", "body", point.core_idea), el("p", "quiet", point.source_creator));
  const flagged = notes(point);
  if (flagged.length) root.append(el("p", "quiet", flagged.join("")));
  for (const [title, text] of [
    ["位置", point.position.natural_language],
    ["局势", point.situation],
    ["自身技能", point.own_skill_state],
    ["决策", point.decision_analysis]
  ]) {
    const section = el("section");
    section.append(el("h3", null, title), el("p", "body", text));
    if (title === "位置") {
      const list = el("ul");
      for (const tag of point.position.role_area_tags) list.append(el("li", null, tag));
      section.insertBefore(list, section.lastChild);
    }
    root.append(section);
  }
  root.append(el("p", "quiet", point.version_tag));
  const link = el("a", null, "原视频");
  link.href = point.source_video;
  link.target = "_blank";
  link.rel = "noreferrer";
  root.append(link);
  return root;
}

function draw() {
  app.replaceChildren();
  const heroes = [...new Set(state.points.map(point => point.hero))];
  const maps = mapsOf(state.hero);
  const points = visiblePoints();

  const library = el("aside", "library");
  const title = el("div", "top");
  title.append(el("h1", null, "守望知识库"), el("p", "count", String(points.length) + " 条"));
  const heroRow = el("div", "row");
  for (const hero of heroes) {
    const button = el("button", "choice", hero);
    button.type = "button";
    button.setAttribute("aria-pressed", String(hero === state.hero));
    button.addEventListener("click", () => chooseHero(hero));
    heroRow.append(button);
  }
  const mapRow = el("div", "maps");
  for (const item of maps) {
    const button = el("button", "choice");
    button.type = "button";
    button.setAttribute("aria-pressed", String(item.map === state.map));
    button.append(el("span", null, item.map), el("span", "count", String(item.count)));
    button.addEventListener("click", () => chooseMap(item.map));
    mapRow.append(button);
  }
  const pointRow = el("div", "points");
  for (const point of points) {
    const button = el("button", "point");
    button.type = "button";
    button.setAttribute("aria-pressed", String(point.id === state.selectedId));
    button.append(el("span", "time", point.timestamp), el("span", "idea", point.core_idea));
    button.addEventListener("click", () => {
      state.selectedId = point.id;
      state.sheet = true;
      draw();
    });
    pointRow.append(button);
  }
  library.append(title, heroRow, mapRow, pointRow);

  const center = el("section", "center");
  const top = el("header", "top");
  top.append(el("p", null, state.hero + " · " + state.map));
  const fresh = el("button", "text-btn", "新局面");
  fresh.type = "button";
  fresh.addEventListener("click", () => { resetThread(); draw(); });
  top.append(fresh);

  const transcript = el("div", "transcript");
  if (!state.turns.length) {
    transcript.append(el("p", "quiet", "选好地图后，用一句话描述局面。回答只引用这张图上的教学点，并标明尚未验收的种子。"));
  } else {
    const turns = el("div", "turns");
    const lastAdvice = [...state.turns].reverse().find(turn => turn.role === "assistant");
    for (const turn of state.turns) {
      if (turn.role === "user") {
        const article = el("article");
        article.append(el("p", "kicker", turn.prompt || "局面"), el("p", "body", turn.text));
        turns.append(article);
      } else {
        const article = el("article", "answer");
        article.append(el("p", "kicker", "依据"));
        if (!turn.result.citations.length) {
          article.append(el("p", "body", turn.result.library_empty ? "库内没有命中。" : "这次没有引用教学点。"));
        }
        for (const cite of turn.result.citations) {
          const button = el("button", "cite");
          button.type = "button";
          button.setAttribute("aria-pressed", String(cite.id === state.selectedId));
          button.append(el("span", "time", cite.timestamp), el("span", "idea", cite.core_idea));
          button.addEventListener("click", () => {
            state.selectedId = cite.id;
            state.sheet = true;
            draw();
          });
          article.append(button);
        }
        if (!turn.result.basis_only) {
          article.append(el("p", "kicker", "建议"));
          const suggestions = turn.result.suggestions || [];
          if (suggestions.length) {
            for (const item of suggestions) {
              const line = el("p", "body");
              if (item.supplement) line.append(el("span", "mark", "模型补充"));
              line.append(document.createTextNode(item.text));
              article.append(line);
            }
          } else {
            article.append(el("p", "body", turn.result.advice));
          }
          if (turn.result.thinking) {
            article.append(el("p", "kicker", "思考"), el("p", "thinking", turn.result.thinking));
          }
        }
        if (turn.result.missing.length) {
          const list = el("ul", "missing");
          for (const item of turn.result.missing) list.append(el("li", null, item.question));
          article.append(list);
        }
        if (turn === lastAdvice && turn.result.citations.length) {
          const basis = el("button", "text-btn", "依据是什么");
          basis.type = "button";
          basis.disabled = state.busy;
          basis.addEventListener("click", () => {
            const cited = turn.result.citations[0];
            state.turns.push(
              { role: "user", text: "依据是什么", prompt: "依据是什么" },
              {
                role: "assistant",
                result: {
                  advice: "",
                  citations: turn.result.citations,
                  missing: [],
                  suggestions: [],
                  thinking: "",
                  model_used: false,
                  basis_only: true,
                  library_empty: false
                }
              }
            );
            if (cited) state.selectedId = cited.id;
            draw();
          });
          article.append(basis);
        }
        turns.append(article);
      }
    }
    if (state.busy) turns.append(el("p", "quiet", "对照教学点"));
    transcript.append(turns);
  }

  const form = el("form", "composer");
  const entry = el("div", "entry");
  const field = el("textarea");
  field.value = state.draft;
  field.rows = 2;
  field.placeholder = placeholder();
  field.setAttribute("aria-label", field.placeholder);
  field.addEventListener("input", () => { state.draft = field.value; });
  field.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  const send = el("button", "send", "发送");
  send.type = "submit";
  send.disabled = state.busy || !state.draft.trim() || !state.map;
  entry.append(field, send);
  form.append(entry, el("p", "hint", "有密钥时调用 DeepSeek，否则只摘录教学点"));
  form.addEventListener("submit", event => {
    event.preventDefault();
    const text = state.draft.trim();
    if (!text || state.busy || !state.map) return;
    state.draft = "";
    if (!state.facts.situation.trim()) {
      state.facts.situation = text;
      ask("", text);
      return;
    }
    const missing = firstMissing();
    if (missing) {
      state.facts[missing[0]] = text;
      ask("", text, missing[1]);
      return;
    }
    state.facts.situation += "\n" + text;
    ask("", text);
  });
  center.append(top, transcript, form);

  const dock = el("aside", "dock");
  dock.append(el("div", "dock-head", null));
  dock.firstChild.append(el("h2", null, "依据"));
  const body = el("div", "transcript");
  const point = selectedPoint();
  body.append(point ? detail(point) : el("p", "quiet", "选一条教学点，或先问一个局面。"));
  dock.append(body);

  app.append(library, center, dock);
  if (state.sheet && point) {
    const sheet = el("div", "sheet");
    const card = el("div", "sheet-card");
    const head = el("div", "top");
    const close = el("button", "text-btn", "关闭");
    close.type = "button";
    close.addEventListener("click", () => { state.sheet = false; draw(); });
    head.append(el("h2", null, "依据"), close);
    card.append(head, detail(point));
    sheet.addEventListener("click", event => {
      if (event.target === sheet) { state.sheet = false; draw(); }
    });
    sheet.append(card);
    app.append(sheet);
  }
  transcript.scrollTop = transcript.scrollHeight;
}

async function ask(followUp, userText, prompt) {
  state.busy = true;
  if (userText) state.turns.push({ role: "user", text: userText, prompt });
  draw();
  try {
    const response = await fetch("/api/advice", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hero: state.hero, map: state.map, ...state.facts, follow_up: followUp })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "检索失败");
    state.turns.push({ role: "assistant", result });
    if (result.citations[0]) state.selectedId = result.citations[0].id;
  } catch {
    state.turns.push({
      role: "assistant",
      result: { advice: "这次没有检索到教学点。可以再发一次。", citations: [], missing: [], basis: "" }
    });
  } finally {
    state.busy = false;
    draw();
  }
}

const response = await fetch("/api/teaching-points");
const payload = await response.json();
state.points = payload.points || [];
state.hero = state.points[0]?.hero || "";
state.map = mapsOf(state.hero)[0]?.map || "";
state.selectedId = visiblePoints()[0]?.id || "";
draw();
