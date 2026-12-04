"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const ExcelJS = require("exceljs");
const cheerio = require("cheerio");
const { Readable } = require("stream");

const PORT = process.env.PORT || 3000;
const MAX_ROWS = 100;
const MAX_FILE = 5 * 1024 * 1024;

function send(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(data));
}
async function readJSON(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw Object.assign(new Error("File is too large. Maximum size is 5 MB."), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid request."), { status: 400 }); }
}
function textValue(value) {
  if (value == null) return "";
  if (typeof value === "object") {
    if (value.hyperlink) return String(value.hyperlink);
    if (value.text != null) return String(value.text);
    if (value.richText) return value.richText.map(part => part.text).join("");
    if (value.result != null) return String(value.result);
    return "";
  }
  return String(value).trim();
}
function profileUrl(input) {
  try {
    let value = String(input || "").trim();
    if (/^(?:www\.|[a-z]{2}\.)?linkedin\.com\//i.test(value)) value = "https://" + value;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || !/^(?:www\.|[a-z]{2}\.)?linkedin\.com$/i.test(url.hostname) || !/^\/(?:in|company)\/[^/]+\/?$/i.test(url.pathname)) return null;
    return `https://www.linkedin.com${url.pathname.replace(/\/$/, "")}/`;
  } catch { return null; }
}
function typeFor(url) { return /\/company\//i.test(url || "") ? "Company" : "Person"; }
function parseSheet(sheet) {
  const rows = [];
  sheet.eachRow((row) => rows.push(row.values.slice(1).map(textValue)));
  if (!rows.length) throw Object.assign(new Error("The spreadsheet is empty."), { status: 400 });
  const header = rows[0].map(v => v.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const find = (re) => header.findIndex(v => re.test(v));
  let urlIndex = find(/^(linkedin|linkedinurl|linkedinprofile|linkedinprofileurl|linkedinlink|profile|profileurl|profilelink|url|link)$/);
  const hasHeader = urlIndex !== -1;
  if (!hasHeader) urlIndex = rows[0].findIndex(v => profileUrl(v));
  if (urlIndex === -1) throw Object.assign(new Error("Add a LinkedIn URL column to your spreadsheet."), { status: 400 });
  const indexes = hasHeader ? {
    name: find(/^(name|fullname|company|companyname)$/),
    designation: find(/^(designation|title|jobtitle|role|position)$/),
    email: find(/^(email|emailaddress)$/),
    phone: find(/^(phone|phonenumber|mobile|mobilenumber|telephone)$/),
  } : {};
  const dataRows = rows.slice(hasHeader ? 1 : 0).filter(row => row.some(Boolean));
  if (dataRows.length > MAX_ROWS) throw Object.assign(new Error(`Please upload at most ${MAX_ROWS} profiles at a time.`), { status: 400 });
  if (!dataRows.length) throw Object.assign(new Error("No profile rows found in the spreadsheet."), { status: 400 });
  return dataRows.map(row => {
    const originalUrl = row[urlIndex] || "";
    const url = profileUrl(originalUrl);
    return { url: url || originalUrl, type: url ? typeFor(url) : "—", name: row[indexes.name] || "", designation: row[indexes.designation] || "", email: row[indexes.email] || "", phone: row[indexes.phone] || "", status: url ? "Ready" : "Invalid URL" };
  });
}
function extractPage(html, profileType = "Person") {
  const $ = cheerio.load(html);
  let name = "", designation = "", email = "", phone = "";
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const root = JSON.parse($(el).html());
      const nodes = Array.isArray(root) ? root : [root, ...(root['@graph'] || [])];
      for (const node of nodes) {
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (!types.includes(profileType === "Company" ? "Organization" : "Person")) continue;
        name ||= typeof node.name === "string" ? node.name : "";
        if (profileType === "Person") designation ||= typeof node.jobTitle === "string" ? node.jobTitle : "";
        email ||= typeof node.email === "string" ? node.email.replace(/^mailto:/i, "") : "";
        phone ||= typeof node.telephone === "string" ? node.telephone.replace(/^tel:/i, "") : "";
      }
    } catch { /* Ignore malformed structured data. */ }
  });
  name ||= $("h1").first().text().trim();
  if (profileType === "Person") designation ||= $(".text-body-medium, .top-card-layout__headline").first().text().trim();
  const emailHref = $('a[href^="mailto:"]').first().attr("href") || "";
  const phoneHref = $('a[href^="tel:"]').first().attr("href") || "";
  try { email ||= decodeURIComponent(emailHref.slice(7).split("?")[0]); } catch { /* Ignore malformed links. */ }
  try { phone ||= decodeURIComponent(phoneHref.slice(4).split("?")[0]); } catch { /* Ignore malformed links. */ }
  return { name: name.slice(0, 300), designation: designation.slice(0, 500), email: email.slice(0, 300), phone: phone.slice(0, 100) };
}
async function lookup(url) {
  const canonical = profileUrl(url);
  if (!canonical) return { status: "Invalid URL" };
  try {
    const response = await fetch(canonical, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "user-agent": "Mozilla/5.0 (compatible; ContactSheet/1.0)", accept: "text/html" } });
    if (!response.ok || !(response.headers.get("content-type") || "").includes("text/html")) return { status: "Unavailable" };
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) { await response.body.cancel().catch(() => {}); return { status: "Unavailable" }; }
      chunks.push(chunk);
    }
    const html = Buffer.concat(chunks).toString("utf8");
    if (/authwall|signup\s*to\s*view|sign in to view/i.test(html)) return { status: "Unavailable" };
    const details = extractPage(html, typeFor(canonical));
    return { ...details, status: details.email || details.phone ? "Contact found" : "No contact found" };
  } catch { return { status: "Unavailable" }; }
}
async function importFile(body) {
  if (!body || typeof body.data !== "string" || !/\.(xlsx|csv)$/i.test(body.name || "")) throw Object.assign(new Error("Choose an XLSX or CSV file."), { status: 400 });
  const buffer = Buffer.from(body.data, "base64");
  if (!buffer.length || buffer.length > MAX_FILE) throw Object.assign(new Error("File must be between 1 byte and 5 MB."), { status: 400 });
  const workbook = new ExcelJS.Workbook();
  try {
    if (/\.csv$/i.test(body.name)) await workbook.csv.read(Readable.from(buffer), { map: value => value });
    else await workbook.xlsx.load(buffer);
  } catch { throw Object.assign(new Error("Could not read this spreadsheet. Please check the file and try again."), { status: 400 }); }
  if (!workbook.worksheets.length) throw Object.assign(new Error("The spreadsheet has no sheets."), { status: 400 });
  return parseSheet(workbook.worksheets[0]);
}
async function exportFile(rows) {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw Object.assign(new Error("Invalid export rows."), { status: 400 });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Contacts");
  sheet.columns = [
    { header: "LinkedIn URL", key: "url", width: 48 }, { header: "Profile type", key: "type", width: 16 },
    { header: "Name", key: "name", width: 28 }, { header: "Designation", key: "designation", width: 32 },
    { header: "Email", key: "email", width: 32 }, { header: "Phone", key: "phone", width: 22 }, { header: "Status", key: "status", width: 22 },
  ];
  for (const row of rows) sheet.addRow(Object.fromEntries(["url", "type", "name", "designation", "email", "phone", "status"].map(key => [key, String(row?.[key] || "").slice(0, 2000)])));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  return workbook.xlsx.writeBuffer();
}
const server = http.createServer(async (req, res) => {
  try {
    const route = new URL(req.url, "http://localhost").pathname;
    if (req.method === "POST" && route === "/api/import") return send(res, 200, { rows: await importFile(await readJSON(req)) });
    if (req.method === "POST" && route === "/api/lookup") return send(res, 200, await lookup((await readJSON(req)).url));
    if (req.method === "POST" && route === "/api/export") {
      const buffer = await exportFile((await readJSON(req)).rows);
      res.writeHead(200, { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="contacts.xlsx"', "cache-control": "no-store", "x-content-type-options": "nosniff" });
      return res.end(buffer);
    }
    if (req.method !== "GET") return send(res, 404, { error: "Not found" });
    const files = { "/": ["index.html", "text/html; charset=utf-8"], "/style.css": ["style.css", "text/css; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"] };
    if (!files[route]) return send(res, 404, { error: "Not found" });
    const [file, type] = files[route];
    res.writeHead(200, { "content-type": type, "x-content-type-options": "nosniff" });
    fs.createReadStream(path.join(__dirname, "public", file)).pipe(res);
  } catch (error) { if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : "Something went wrong. Please try again." }); else res.end(); }
});
if (require.main === module) server.listen(PORT, () => console.log(`ContactSheet on :${PORT}`));
module.exports = { server, profileUrl, parseSheet, extractPage, lookup, importFile, exportFile };
