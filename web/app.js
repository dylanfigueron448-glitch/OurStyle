const messagesElement = document.querySelector("#messages");
const welcomeElement = document.querySelector("#welcome");
const form = document.querySelector("#chat-form");
const promptInput = document.querySelector("#prompt");
const sendButton = document.querySelector("#send-button");
const settingsButton = document.querySelector("#settings-button");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsForm = document.querySelector("#settings-form");
const apiKeyInput = document.querySelector("#api-key");
const settingsError = document.querySelector("#settings-error");
const connectionState = document.querySelector("#connection-state");
const connectionLabel = document.querySelector("#connection-label");
const toast = document.querySelector("#toast");

const SESSION_KEY = "ourstyle-api-key";
const history = [];
let isSending = false;
let toastTimer;

function setConnected(connected) {
  connectionState.classList.toggle("connected", connected);
  connectionLabel.textContent = connected ? "API conectada" : "Conecta tu API";
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
}

function addMessage(role, content) {
  const row = document.createElement("div");
  row.className = `message-row ${role}`;

  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = role === "assistant" ? "✦" : "T";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  bubble.textContent = content;

  row.append(avatar, bubble);
  messagesElement.append(row);
  messagesElement.scrollTop = messagesElement.scrollHeight;
  return row;
}

function addTypingIndicator() {
  const row = document.createElement("div");
  row.className = "message-row assistant";
  row.innerHTML = '<span class="message-avatar" aria-hidden="true">✦</span><div class="message-bubble"><span class="typing" aria-label="Escribiendo"><i></i><i></i><i></i></span></div>';
  messagesElement.append(row);
  messagesElement.scrollTop = messagesElement.scrollHeight;
  return row;
}

function setBusy(busy) {
  isSending = busy;
  sendButton.disabled = busy;
  promptInput.disabled = busy;
  if (!busy) promptInput.focus();
}

async function sendMessage(message) {
  const apiKey = sessionStorage.getItem(SESSION_KEY);
  if (!apiKey) {
    settingsDialog.showModal();
    settingsError.textContent = "Configura tu clave antes de enviar mensajes.";
    return;
  }
  if (isSending || !message.trim()) return;

  welcomeElement?.remove();
  history.push({ role: "user", content: message });
  addMessage("user", message);
  const typing = addTypingIndicator();
  setBusy(true);

  try {
    const response = await fetch("/v1/chat", {
      method: "POST",
      headers: {
        "authorization": `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        message,
        history: history.slice(0, -1).slice(-20),
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || `La API respondió con HTTP ${response.status}.`);
    }
    if (typeof result.reply !== "string" || !result.reply.trim()) {
      throw new Error("La API devolvió una respuesta vacía.");
    }
    history.push({ role: "assistant", content: result.reply });
    addMessage("assistant", result.reply);
    setConnected(true);
  } catch (error) {
    history.pop();
    showToast(error.message || "No se pudo conectar con la API.");
    if (error.message.includes("Unauthorized")) {
      sessionStorage.removeItem(SESSION_KEY);
      setConnected(false);
    }
  } finally {
    typing.remove();
    setBusy(false);
  }
}

settingsButton.addEventListener("click", () => {
  apiKeyInput.value = sessionStorage.getItem(SESSION_KEY) || "";
  settingsError.textContent = "";
  settingsDialog.showModal();
  apiKeyInput.focus();
});

document.querySelector("#close-settings").addEventListener("click", () => settingsDialog.close());

settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) settingsDialog.close();
});

settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const key = apiKeyInput.value.trim();
  if (!key) {
    settingsError.textContent = "La clave no puede estar vacía.";
    return;
  }
  sessionStorage.setItem(SESSION_KEY, key);
  settingsDialog.close();
  setConnected(false);
  showToast("Clave guardada en esta sesión.");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = promptInput.value.trim();
  if (!message) return;
  promptInput.value = "";
  promptInput.style.height = "auto";
  sendMessage(message);
});

promptInput.addEventListener("input", () => {
  promptInput.style.height = "auto";
  promptInput.style.height = `${Math.min(promptInput.scrollHeight, 150)}px`;
});

promptInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => {
    promptInput.value = button.dataset.prompt || "";
    form.requestSubmit();
  });
});

if (sessionStorage.getItem(SESSION_KEY)) setConnected(true);
