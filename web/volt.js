const $ = (s) => document.querySelector(s);
const popup = $("dialog"),
  form = $("form"),
  list = $("#list"),
  notice = $("#message");
const samples = [
  ["Mall Samarkand", "Registan Square 1, Samarkand", 39.6542, 66.9597],
  ["Tashkent City Park", "Amir Temur Ave 15, Tashkent", 41.3111, 69.2797],
  ["Bukhara Train Station", "Railway St 3, Bukhara", 39.7745, 64.4229],
].map(([name, address, latitude, longitude]) => ({
  name,
  address,
  latitude,
  longitude,
  totalSlots: 6,
  availableSlots: 6,
}));
let stations = samples,
  user,
  position,
  token;
function make(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function distance(s) {
  const rad = Math.PI / 180,
    a = position.latitude * rad,
    b = s.latitude * rad;
  const h =
    Math.sin((b - a) / 2) ** 2 +
    Math.cos(a) *
      Math.cos(b) *
      Math.sin(((s.longitude - position.longitude) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function render() {
  const q = $("input[type=search]").value.toLowerCase().trim();
  const filtered = stations.filter((s) =>
    (s.name + " " + s.address).toLowerCase().includes(q),
  );
  if (position) filtered.sort((a, b) => distance(a) - distance(b));
  list.textContent = filtered.length ? "" : "Станций не найдено";
  for (const s of filtered) {
    const item = make("article", ""),
      n = Number(s.availableSlots ?? s.available_slots ?? 0),
      total = Number(s.totalSlots ?? s.total_slots ?? 0);
    const foot = make("footer", n + " / " + total + " доступно"),
      meter = make("div", "");
    meter.className = "meter";
    for (let i = 0; i < Math.min(total, 16); i++) {
      const bar = make("em", "");
      if (i < Math.round((n / total) * Math.min(total, 16)))
        bar.className = "ready";
      meter.append(bar);
    }
    foot.prepend(meter);
    item.append(
      make("h3", s.name),
      make(
        "p",
        s.address + (position ? " · " + distance(s).toFixed(1) + " км" : ""),
      ),
      foot,
    );
    const link = make("a", "На карте");
    link.href =
      "https://www.openstreetmap.org/?mlat=" +
      Number(s.latitude) +
      "&mlon=" +
      Number(s.longitude) +
      "&zoom=17";
    link.target = "_blank";
    link.rel = "noreferrer";
    item.append(link);
    if (token && user && n > 0) {
      const start = make("button", "Арендовать");
      start.onclick = () => startRental(s);
      item.append(start);
    }
    list.append(item);
  }
}
async function api(path, data) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401 && token) {
    logout();
    throw Error("Сессия истекла. Войдите заново.");
  }
  if (!r.ok)
    throw Error(
      "Ошибка " + r.status + ". Проверьте данные и доступность сервиса.",
    );
  return r.json();
}
async function load() {
  const owner = token;
  notice.textContent = "Загрузка…";
  try {
    const data = await api("v1/stations");
    if (owner !== token) return;
    stations = data.stations || [];
    render();
    notice.textContent = "";
    if (!user) return;
    const result = await api(
      "v1/rental/history?user_id=" + encodeURIComponent(user),
    );
    if (owner !== token) return;
    $("#rentals").replaceChildren();
    $("#rental").hidden = !result.rentals?.length;
    for (const r of result.rentals || []) {
      const id = r.rentalId || r.rental_id;
      const row = make("article", "");
      row.append(make("b", r.status), make("p", id));
      if (r.status === "ACTIVE" && stations.length) {
        const finish = make("button", "Вернуть устройство");
        finish.onclick = () => finishRental(id);
        row.append(finish);
      }
      $("#rentals").append(row);
    }
  } catch (e) {
    if (token === owner) notice.textContent = e.message;
  }
}
function ask(title, field, label, confirm, submit) {
  form.replaceChildren();
  $("dialog h2").textContent = title;
  $("#error").textContent = "";
  const input = make("label", label);
  input.append(field);
  field.required = true;
  const btn = make("button", confirm);
  form.append(input, btn);
  if (!popup.open) popup.showModal();
  field.focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    btn.disabled = true;
    $(".close").disabled = true;
    try {
      await submit(field.value.trim());
    } catch (error) {
      $("#error").textContent = error.message;
    } finally {
      btn.disabled = false;
      $(".close").disabled = false;
    }
  };
}
popup.oncancel = (e) => {
  if ($(".close").disabled) e.preventDefault();
};
$(".close").onclick = () => popup.close();
function logout() {
  token = user = null;
  location.reload();
}
$("#sign").onclick = () => {
  if (token) return logout();
  const phone = make("input", "");
  phone.type = "tel";
  phone.placeholder = "+998…";
  ask("Войти", phone, "Телефон", "Получить код", async (number) => {
    const r = await api("auth/phone", { phone: number });
    if (!r.success) throw Error("Не удалось запросить код");
    const code = make("input", "");
    code.autocomplete = "one-time-code";
    ask("Подтверждение", code, "Код из сообщения", "Войти", async (value) => {
      const result = await api("auth/verify", { phone: number, code: value });
      token = result.accessToken || result.access_token;
      if (!token) throw Error("Не удалось подтвердить код");
      user = result.userId || result.user_id;
      popup.close();
      stations = [];
      render();
      $("#hint").textContent =
        "Выберите станцию. Для аренды понадобится ID привязанной карты.";
      $("#mode").textContent = "В сети";
      $("#sign").textContent = "Выйти";
      $("#reload").hidden = false;
      await load();
    });
  });
};
function startRental(s) {
  const card = make("input", "");
  card.placeholder = "UUID";
  card.pattern = "[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";
  const idempotencyKey = crypto.randomUUID();
  ask(
    s.name,
    card,
    "ID карты из API. Аренда запускает тестовое списание 50.00. Номер карты вводить не нужно.",
    "Подтвердить аренду",
    async (cardId) => {
      const r = await api("v1/rental", {
        userId: user,
        stationId: s.id,
        cardId,
        idempotencyKey,
      });
      popup.close();
      await load();
      notice.textContent =
        "Запрос аренды: " + r.status + ". Обновите список для проверки.";
    },
  );
}
function finishRental(rentalId) {
  const select = make("select", "");
  for (const s of stations) select.add(new Option(s.name, s.id));
  ask(
    "Возврат",
    select,
    "Станция возврата",
    "Завершить аренду",
    async (returnStationId) => {
      await api("v1/rental/finish", { rentalId, returnStationId });
      popup.close();
      await load();
    },
  );
}
$("#reload").onclick = load;
$("#locate").onclick = () => {
  if (!navigator.geolocation) {
    notice.textContent = "Геолокация недоступна";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (p) => {
      position = p.coords;
      notice.textContent = "По расстоянию от вас";
      render();
    },
    () =>
      (notice.textContent =
        "Не удалось определить местоположение. Найдите город вручную."),
    { timeout: 8000 },
  );
};
$("input[type=search]").oninput = render;
render();
