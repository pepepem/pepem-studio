const $ = id => document.getElementById(id);
let list = [], settings = { ...defaultSettings }, picking = null;

const say = text => $("status").textContent = text;
const store = (key, value) => put(key, value).then(() => say("保存しました"))
  .catch(() => say("保存できませんでした。空き容量を確認し、JSONに書き出してください"));
const save = () => store("characters", list);
const saveSettings = () => { applySettings(settings); store("settings", settings); };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const button = (textContent, onclick, props) => el("button", { textContent, onclick, ...props });
function danger(label, action) {
  const b = button(label, () => {
    if (b.dataset.armed) return action();
    b.dataset.armed = 1;
    b.textContent = "もう一度押すと実行";
    setTimeout(() => { delete b.dataset.armed; b.textContent = label; }, 3000);
  });
  return b;
}
function change(fn) { fn(); render(); save(); }
function pick(done) { picking = done; $("file").click(); }

function stats(c) {
  const rows = c.stats.map((s, i) => {
    const out = el("output", { textContent: s[1] });
    const name = el("input", { value: s[0], placeholder: "項目名", maxLength: 8 });
    const range = el("input", { type: "range", min: 0, max: 10, value: s[1], ariaLabel: "数値" });
    name.oninput = () => { s[0] = name.value; save(); };
    range.oninput = () => { s[1] = out.textContent = +range.value; save(); };
    return el("div", { className: "stat" }, name, range, out,
      button("×", () => change(() => c.stats.splice(i, 1)), { ariaLabel: "項目を削除" }));
  });
  return el("div", { className: "stats" }, ...rows,
    button("＋ステータス項目", () => change(() => c.stats.push(["固有項目", 5])), { disabled: c.stats.length >= 8 }));
}

function songFields(c) {
  const song = c.song || { url: "", title: "", artist: "" };
  const err = el("p", { className: "err", role: "alert" });
  const field = (key, placeholder, props = {}) => {
    const input = el("input", { value: song[key], placeholder, ...props });
    input.oninput = () => {
      if (key === "url") {
        const v = input.value.trim(), ok = v ? nanaUrl(v) : "";
        err.textContent = v && !ok ? "nanaの投稿URL（https://nana-music.com/…）を入力してください。このURLは保存されません" : "";
        song.url = ok; // 不正なURLは保存しない
      } else song[key] = input.value;
      c.song = song;
      save();
    };
    return input;
  };
  return el("div", { className: "song-edit" }, el("span", { textContent: "テーマソング（nana）。URLが空だと非表示" }),
    field("url", "nanaの投稿URL", { type: "url", maxLength: 300 }),
    err, field("title", "楽曲タイトル", { maxLength: 80 }), field("artist", "アーティスト名（任意）", { maxLength: 60 }));
}

function row(c, i) {
  const thumb = el("button", { className: "portrait", ariaLabel: "画像を選ぶ" });
  thumb.style.setProperty("--c", c.color);
  thumb.append(c.image ? el("img", { src: c.image, alt: "" }) : c.emoji || "？");
  thumb.onclick = () => pick(url => change(() => c.image = url));
  const bind = (tag, key, props) => {
    const input = el(tag, { ...props, value: c[key] });
    input.oninput = () => { c[key] = input.value; save(); };
    if (key === "emoji" || key === "color") input.onchange = render;
    return input;
  };
  const swap = d => change(() => [list[i], list[i + d]] = [list[i + d], list[i]]);
  const tools = el("div", { className: "line" },
    button("↑ 前へ", () => swap(-1), { disabled: i === 0 }),
    button("↓ 後へ", () => swap(1), { disabled: i === list.length - 1 }),
    danger("削除", () => change(() => list.splice(i, 1))));
  if (c.image) tools.append(button("画像を外す", () => change(() => c.image = "")));
  return el("div", { className: "row" }, thumb, el("div", { className: "fields" },
    bind("input", "name", { placeholder: "名前" }),
    bind("input", "title", { placeholder: "二つ名" }),
    bind("textarea", "desc", { placeholder: "説明文", rows: 3 }),
    el("div", { className: "line" },
      bind("input", "emoji", { className: "emo", ariaLabel: "絵文字" }),
      bind("input", "color", { type: "color", ariaLabel: "テーマカラー" })),
    songFields(c), stats(c), tools));
}

function render() {
  $("bg").value = settings.bg;
  $("tint").value = settings.tint;
  $("list").replaceChildren(...list.map(row));
}

// WebP非対応（Safariなど）は、透過なしならJPEG、透過ありは小さめのPNG
function encode(canvas, ctx) {
  const webp = canvas.toDataURL("image/webp", .85);
  if (webp.startsWith("data:image/webp")) return webp;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let alpha = false;
  for (let i = 3; i < pixels.length && !alpha; i += 4) alpha = pixels[i] < 255;
  if (!alpha) return canvas.toDataURL("image/jpeg", .85);
  const k = Math.min(1, 700 / Math.max(canvas.width, canvas.height));
  const small = el("canvas", { width: Math.round(canvas.width * k), height: Math.round(canvas.height * k) });
  small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/png");
}

// 長辺を縮小して data URL にする
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
    const canvas = el("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    picking(encode(canvas, ctx));
  } catch {
    say("この画像は読み込めませんでした。JPEGかPNGを選んでください");
  }
};

$("add").onclick = () => {
  change(() => list.push({ id: Date.now().toString(36), name: "NEW", title: "", desc: "", emoji: "⭐", color: "#63b8df", image: "",
    stats: [...defaultLabels.slice(0, 4), "固有項目"].map(l => [l, 5]) }));
  $("list").lastElementChild.scrollIntoView({ behavior: "smooth" });
};
$("reset").replaceWith(danger("初期状態に戻す", () => {
  ({ characters: list, settings } = clean({ characters: defaults }));
  saveSettings(); render(); save();
}));
$("bg").oninput = () => { settings.bg = $("bg").value; saveSettings(); };
$("tint").oninput = () => { settings.tint = +$("tint").value; saveSettings(); };
$("bgpick").onclick = () => pick(url => { settings.bgImage = url; saveSettings(); });
$("bgclear").onclick = () => { settings.bgImage = ""; saveSettings(); };

$("export").onclick = () => {
  const blob = new Blob([JSON.stringify(clean({ characters: list, settings }))], { type: "application/json" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "data.json" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
function replaceWith(data) {
  if (!confirm("今の内容を、読み込むデータで置き換えますか？")) return;
  ({ characters: list, settings } = data);
  saveSettings(); render(); save();
}
$("published").onclick = async () => {
  try {
    const res = await fetch("../pepem-collection/data.json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    replaceWith(clean(await res.json()));
  } catch {
    say("公開中のデータを読み込めませんでした。pepem-collectionにdata.jsonがあるか確認してください");
  }
};
$("import").onclick = () => $("json").click();
$("json").onchange = async () => {
  const file = $("json").files[0];
  $("json").value = "";
  if (!file) return;
  try {
    const data = clean(JSON.parse(await file.text()));
    replaceWith(data);
  } catch {
    say("JSONを読み込めませんでした。このアプリで書き出したファイルを選んでください");
  }
};

const controls = [...document.querySelectorAll(".editor button, .editor input")];
controls.forEach(b => b.disabled = true);
loadData()
  .then(data => {
    ({ characters: list, settings } = data);
    document.querySelectorAll(".editor button, .editor input").forEach(b => b.disabled = false);
    applySettings(settings); render();
  })
  .catch(() => say("保存データを読み込めませんでした。再読み込みしてください"));
