const test = require("node:test");
const assert = require("node:assert/strict");
const { baseDomain, isSameSite, pathMatches, isBlockedUrl, normalizePageUrl } = require("../../src/main/url-rules");

test("baseDomain keeps the registrable part of a hostname", () => {
  assert.equal(baseDomain("www.facebook.com"), "facebook.com");
  assert.equal(baseDomain("m.facebook.com"), "facebook.com");
  assert.equal(baseDomain("facebook.com"), "facebook.com");
  assert.equal(baseDomain("WWW.YouTube.COM."), "youtube.com");
});

test("baseDomain handles country second-level suffixes", () => {
  assert.equal(baseDomain("news.bbc.co.uk"), "bbc.co.uk");
  assert.equal(baseDomain("exam.tu.edu.np"), "tu.edu.np");
  assert.equal(baseDomain("www.example.com.np"), "example.com.np");
  // A generic TLD with a "co" label is not a country suffix.
  assert.equal(baseDomain("a.co.example.com"), "example.com");
});

test("baseDomain leaves IPs and single-label hosts alone", () => {
  assert.equal(baseDomain("127.0.0.1"), "127.0.0.1");
  assert.equal(baseDomain("localhost"), "localhost");
  assert.equal(baseDomain("[::1]"), "[::1]");
});

test("isSameSite compares base domains of http(s) URLs only", () => {
  assert.ok(isSameSite("https://m.facebook.com/x", "https://www.facebook.com/y"));
  assert.ok(!isSameSite("https://facebook.com.evil.com/", "https://www.facebook.com/"));
  assert.ok(!isSameSite("https://evilfacebook.com/", "https://www.facebook.com/"));
  assert.ok(!isSameSite("file:///C:/x", "https://www.facebook.com/"));
  assert.ok(!isSameSite("not a url", "https://www.facebook.com/"));
});

test("pathMatches matches whole segments anywhere in the path", () => {
  assert.ok(pathMatches("/reel/123", "/reel"));
  assert.ok(pathMatches("/somepage/reel", "/reel"));
  assert.ok(pathMatches("/Watch/", "/watch"));
  assert.ok(pathMatches("/a/feed/shorts/b", "/feed/shorts"));
  assert.ok(!pathMatches("/reels", "/reel"));
  assert.ok(!pathMatches("/reeltalk", "/reel"));
  assert.ok(!pathMatches("/watchmojo", "/watch"));
  assert.ok(!pathMatches("/feed", "/feed/shorts"));
  assert.ok(!pathMatches("/anything", "/"));
});

test("isBlockedUrl ignores query strings, hashes and non-http URLs", () => {
  const blockPaths = ["/watch", "/shorts"];
  assert.ok(isBlockedUrl("https://www.facebook.com/watch/?v=1", blockPaths));
  assert.ok(isBlockedUrl("https://www.youtube.com/shorts/abc", blockPaths));
  assert.ok(!isBlockedUrl("https://www.facebook.com/page?next=/watch", blockPaths));
  assert.ok(!isBlockedUrl("https://www.facebook.com/page#/watch", blockPaths));
  assert.ok(!isBlockedUrl("https://www.youtube.com/watch2", blockPaths));
  assert.ok(!isBlockedUrl("about:blank", blockPaths));
  assert.ok(!isBlockedUrl("https://x.com/watch", []));
  assert.ok(!isBlockedUrl("https://x.com/watch", undefined));
});

test("isBlockedUrl decodes percent-encoded paths", () => {
  assert.ok(isBlockedUrl("https://www.youtube.com/%73horts/abc", ["/shorts"]));
  assert.ok(!isBlockedUrl("https://www.youtube.com/%E0%A4", ["/shorts"])); // malformed, no throw
});

test("normalizePageUrl accepts bare and full URLs on the allowed domain", () => {
  assert.equal(normalizePageUrl("facebook.com/tuocoexam", "facebook.com"), "https://facebook.com/tuocoexam");
  assert.equal(
    normalizePageUrl("  https://www.facebook.com/tuocoexam#posts ", "facebook.com"),
    "https://www.facebook.com/tuocoexam",
  );
  assert.equal(normalizePageUrl("http://m.facebook.com/x", "facebook.com"), "http://m.facebook.com/x");
});

test("normalizePageUrl rejects anything else with a readable message", () => {
  const reject = (input, pattern) => assert.throws(() => normalizePageUrl(input, "facebook.com"), pattern);
  reject("", /URL is required/);
  reject(undefined, /URL is required/);
  reject("youtube.com/x", /Only facebook\.com URLs/);
  reject("https://facebook.com.evil.com/x", /Only facebook\.com URLs/);
  reject("ftp://facebook.com/x", /Only http/);
  reject("file:///C:/Windows", /Only http/);
  reject("javascript:alert(1)", /not a valid URL/);
  reject("https://user:pw@facebook.com/x", /username or password/);
});
