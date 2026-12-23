import { test, expect } from "@playwright/test";
import { escapeHtml, isSafeUrl, renderEmailHtml } from "@/lib/email/render";

// The one place that draws an e-mail as a page from its words (task 0079).

const draw = (text: string, school?: string) => renderEmailHtml({ subject: "Notice", text, school });

test("everything it is given is read as words", () => {
  const html = renderEmailHtml({ subject: `<b>"A" & 'B'</b>`, text: "<script>x()</script>\na < b", school: "<i>School</i>" });
  expect(html).toContain("&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;");
  expect(html).toContain("&lt;script&gt;x()&lt;/script&gt;<br>a &lt; b");
  expect(html).toContain("&lt;i&gt;School&lt;/i&gt;");
  for (const tag of ["<script", "<b>", "<i>"]) expect(html, tag).not.toContain(tag);
  expect(escapeHtml("&lt;")).toBe("&amp;lt;");
});

test("blank lines part paragraphs and single line breaks are kept", () => {
  const html = draw("one\ntwo\n\nthree\r\nfour");
  expect(html).toContain(">one<br>two</p>");
  expect(html).toContain(">three<br>four</p>");
});

test("a line that is only a web address becomes a button named by the line above it", () => {
  const html = draw("View the invoice:\nhttps://school.example/i/1");
  expect(html).toContain('href="https://school.example/i/1"');
  expect(html).toContain(">View the invoice</a>");
  expect(html).not.toContain("View the invoice:");
  expect(draw("https://school.example/reset-password")).toContain(">Choose a new password</a>");
  expect(draw("Read it at https://school.example/x today")).not.toContain("<a ");
});

test("only a plain http(s) address is made into a link", () => {
  for (const good of ["http://a.example/", "https://a.example/x?y=1&z=2"]) expect(isSafeUrl(good), good).toBe(true);
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "https://name@a.example/", "https://a.example/ x", "//a.example/x", "x"])
    expect(isSafeUrl(bad), bad).toBe(false);
  expect(draw("javascript:alert(1)")).not.toContain("<a ");
});

test("a notice is headed and signed by the school, account mail by the product", () => {
  expect(draw("x", "Hill School")).toContain("Sent by Hill School through ");
  expect(draw("x")).toContain("Sent by ");
  expect(draw("x")).not.toContain(" through ");
});
