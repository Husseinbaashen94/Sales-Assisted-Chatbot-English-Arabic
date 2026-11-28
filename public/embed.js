/*
 * Sales chat widget. Add to any site:
 *   <script src="https://YOUR-CHAT-DOMAIN/embed.js" defer></script>
 * Optional attributes: data-position="left|right" data-color="#1b2340"
 */
(function () {
  if (window.__salesChatLoaded) return;
  window.__salesChatLoaded = true;

  var script = document.currentScript;
  var origin = new URL(script.src).origin;
  var side = script.getAttribute("data-position") === "right" ? "right" : "left";
  var color = script.getAttribute("data-color") || "#1b2340";

  var frame = document.createElement("iframe");
  frame.src = origin + "/widget";
  frame.title = "Sales chat";
  frame.setAttribute("allow", "clipboard-write");
  frame.style.cssText =
    "position:fixed;bottom:88px;" + side + ":16px;width:380px;height:600px;max-width:calc(100vw - 32px);" +
    "max-height:calc(100dvh - 110px);border:0;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);" +
    "z-index:2147483646;display:none;background:#fff;";

  var button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", "Open chat / افتح المحادثة");
  button.innerHTML =
    '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  button.style.cssText =
    "position:fixed;bottom:16px;" + side + ":16px;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;" +
    "background:" + color + ";box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:2147483647;display:grid;place-items:center;";

  var open = false;
  button.addEventListener("click", function () {
    open = !open;
    frame.style.display = open ? "block" : "none";
    button.setAttribute("aria-expanded", String(open));
  });

  document.body.appendChild(frame);
  document.body.appendChild(button);
})();
