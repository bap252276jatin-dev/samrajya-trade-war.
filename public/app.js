"use strict";
const $ = (selector) => document.querySelector(selector);
let rows = [];
let busy = false;
let toastTimer;
function toast(message) {
  const box = $("#toast"); box.textContent = message; box.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => box.classList.remove("show"), 4500);
}
function escapeHTML(value) { return String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function normalizeUrl(value) {
  try {
    let input = value.trim();
    if (/^(?:www\.|[a-z]{2}\.)?linkedin\.com\//i.test(input)) input = "https://" + input;
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !/^(?:www\.|[a-z]{2}\.)?linkedin\.com$/i.test(url.hostname) || !/^\/(?:in|company)\/[^/]+\/?$/i.test(url.pathname)) return null;
    return `https://www.linkedin.com${url.pathname.replace(/\/$/, "")}/`;
  } catch { return null; }
}
function render() {
  const found = rows.filter(row => row.email || row.phone).length;
  const review = rows.filter(row => ["Unavailable", "No contact found", "Invalid URL"].includes(row.status)).length;
  $("#totalStat").textContent = rows.length; $("#foundStat").textContent = found; $("#reviewStat").textContent = review;
  $("#countPill").textContent = rows.length;
  $("#tableCount").textContent = `${rows.length} ${rows.length === 1 ? "profile" : "profiles"}`;
  $("#tableFooter").textContent = `Showing ${rows.length} ${rows.length === 1 ? "profile" : "profiles"}`;
  $("#emptyState").hidden = rows.length > 0;
  $("#extractBtn").disabled = busy || !rows.some(row => normalizeUrl(row.url));
  $("#exportBtn").disabled = busy || !rows.length;
  $("#clearBtn").disabled = busy || !rows.length;
  $("#fileInput").disabled = busy; $("#addLinks").disabled = busy;
  $("#tableBody").innerHTML = rows.map(row => {
    const valid = normalizeUrl(row.url), label = row.name || (valid ? valid.split("/").filter(Boolean).pop() : "Invalid profile");
    const profile = valid ? `<a href="${escapeHTML(valid)}" target="_blank" rel="noopener noreferrer">${escapeHTML(row.type)} profile ↗</a>` : `<span>${escapeHTML(row.url || "No URL")}</span>`;
    const badge = row.status === "Contact found" ? "found" : ["Unavailable", "No contact found", "Invalid URL"].includes(row.status) ? "review" : "";
    return `<tr><td><div class="profile-cell"><span class="profile-avatar">${escapeHTML((row.name || row.type || "?")[0].toUpperCase())}</span><div><strong>${escapeHTML(label)}</strong>${profile}</div></div></td><td>${escapeHTML(row.designation) || "—"}</td><td>${escapeHTML(row.email) || "—"}</td><td>${escapeHTML(row.phone) || "—"}</td><td><span class="badge ${badge}">${escapeHTML(row.status)}</span></td></tr>`;
  }).join("");
}
async function request(url, payload) {
  const response = await fetch(url, { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(payload) });
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || "Something went wrong. Please try again."); }
  return response;
}
async function loadFile(file) {
  if (!file || busy) return;
  if (!/\.(xlsx|csv)$/i.test(file.name) || file.size > 5 * 1024 * 1024 || !file.size) return toast("Choose an XLSX or CSV file up to 5 MB.");
  busy = true; render();
  try {
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.onerror = reject; reader.readAsDataURL(file); });
    const result = await (await request("/api/import", { name:file.name, data })).json();
    rows = result.rows; toast(`${rows.length} ${rows.length === 1 ? "profile" : "profiles"} added. Ready to find contacts.`);
  } catch (error) { toast(error.message || "Could not read the file."); }
  finally { busy = false; $("#fileInput").value = ""; render(); }
}
const dropzone = $("#dropzone");
dropzone.addEventListener("click", () => { if (!busy) $("#fileInput").click(); });
dropzone.addEventListener("keydown", event => { if ((event.key === "Enter" || event.key === " ") && !busy) { event.preventDefault(); $("#fileInput").click(); } });
$("#fileInput").addEventListener("change", event => loadFile(event.target.files[0]));
["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add("dragging"); }));
["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove("dragging"); }));
dropzone.addEventListener("drop", event => loadFile(event.dataTransfer.files[0]));
$("#pasteToggle").addEventListener("click", () => { const area = $("#pasteArea"); area.hidden = !area.hidden; if (!area.hidden) $("#links").focus(); });
$("#addLinks").addEventListener("click", () => {
  const links = $("#links").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!links.length) return toast("Paste at least one LinkedIn profile URL.");
  if (rows.length + links.length > 100) return toast("Add up to 100 profiles at a time.");
  rows.push(...links.map(input => { const url = normalizeUrl(input); return { url:url || input, type:url ? (/\/company\//i.test(url) ? "Company" : "Person") : "—", name:"", designation:"", email:"", phone:"", status:url ? "Ready" : "Invalid URL" }; }));
  $("#links").value = ""; $("#pasteArea").hidden = true; render(); toast(`${links.length} ${links.length === 1 ? "profile" : "profiles"} added.`);
});
$("#clearBtn").addEventListener("click", () => { rows = []; render(); });
$("#extractBtn").addEventListener("click", async () => {
  busy = true; render();
  const validRows = rows.filter(row => normalizeUrl(row.url));
  for (let i = 0; i < validRows.length; i++) {
    const row = validRows[i]; row.status = "Checking"; $("#extractText").textContent = `Checking ${i + 1} of ${validRows.length}`; render();
    try {
      const result = await (await request("/api/lookup", { url:row.url })).json();
      for (const field of ["name", "designation", "email", "phone"]) if (!row[field] && result[field]) row[field] = result[field];
      row.status = result.status;
    } catch { row.status = "Unavailable"; }
  }
  busy = false; $("#extractText").textContent = "Find contacts"; render(); toast("Profile check complete. Review the status of each row.");
});
$("#exportBtn").addEventListener("click", async () => {
  try {
    const response = await request("/api/export", { rows }); const blob = await response.blob();
    const url = URL.createObjectURL(blob), link = document.createElement("a"); link.href = url; link.download = "contacts.xlsx"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast(error.message); }
});
render();
