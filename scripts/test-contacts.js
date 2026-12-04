"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { profileUrl, extractPage, importFile, exportFile, lookup } = require("../contact-server");

test("accepts only personal or company LinkedIn HTTPS profiles", () => {
  assert.equal(profileUrl("linkedin.com/in/test?trk=abc"), "https://www.linkedin.com/in/test/");
  assert.equal(profileUrl("https://uk.linkedin.com/company/example/"), "https://www.linkedin.com/company/example/");
  for (const url of ["https://linkedin.com.evil.test/in/a", "http://linkedin.com/in/a", "https://linkedin.com@evil.test/in/a", "https://linkedin.com/school/a", "https://linkedin.com:444/in/a"]) assert.equal(profileUrl(url), null);
});

test("imports CSV and preserves supplied details and invalid rows", async () => {
  const csv = "LinkedIn Profile URL,Name,Designation,Email,Phone\nhttps://www.linkedin.com/in/alex,Alex,Manager,alex@example.test,+123456789\ninvalid,Company,,,,\n";
  const rows = await importFile({ name: "contacts.csv", data: Buffer.from(csv).toString("base64") });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { url: "https://www.linkedin.com/in/alex/", type: "Person", name: "Alex", designation: "Manager", email: "alex@example.test", phone: "+123456789", status: "Ready" });
  assert.equal(rows[1].status, "Invalid URL");
});

test("imports hyperlink cells from XLSX and exports contact data as text", async () => {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet("Profiles");
  sheet.addRow(["LinkedIn", "Email"]);
  sheet.addRow([{ text: "Profile", hyperlink: "https://www.linkedin.com/company/example/" }, "=not-a-formula"]);
  const input = await book.xlsx.writeBuffer();
  const rows = await importFile({ name: "contacts.xlsx", data: Buffer.from(input).toString("base64") });
  assert.equal(rows[0].type, "Company");
  assert.equal(rows[0].email, "=not-a-formula");
  const result = new ExcelJS.Workbook(); await result.xlsx.load(await exportFile(rows));
  assert.equal(result.worksheets[0].getCell("E2").value, "=not-a-formula");
  assert.equal(result.worksheets[0].getCell("A2").value, "https://www.linkedin.com/company/example/");
});

test("extracts only explicit contact fields from a public profile", () => {
  const html = `<h1>Alex Example</h1><div class="top-card-layout__headline">Director</div><a href="mailto:alex%40example.test">Email</a><a href="tel:%2B123456789">Call</a>`;
  assert.deepEqual(extractPage(html), { name:"Alex Example", designation:"Director", email:"alex@example.test", phone:"+123456789" });
  assert.deepEqual(extractPage('<script type="application/ld+json">{"@type":"Organization","name":"Example Co","email":"hello@example.test","telephone":"+123"}</script>', "Company"), { name:"Example Co", designation:"", email:"hello@example.test", phone:"+123" });
});

test("treats restricted or redirected profiles as unavailable", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => new Response("", { status: 999 });
    assert.equal((await lookup("https://linkedin.com/in/example")).status, "Unavailable");
    global.fetch = async () => new Response("", { status: 302, headers: { location: "http://localhost/" } });
    assert.equal((await lookup("https://linkedin.com/in/example")).status, "Unavailable");
  } finally { global.fetch = original; }
});


test("does not treat a company's industry as a person's designation", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => new Response('<h1>Example Co</h1><div class="top-card-layout__headline">Software Development</div>', { headers: { "content-type": "text/html" } });
    const result = await lookup("https://www.linkedin.com/company/example/");
    assert.equal(result.name, "Example Co");
    assert.equal(result.designation, "");
    assert.equal(result.status, "No contact found");
  } finally { global.fetch = original; }
});
