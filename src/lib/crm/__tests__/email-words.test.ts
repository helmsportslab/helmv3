// The owner changes a designed email by its words. A lost tag or a stale link would only show in a coach's inbox.
import { describe, expect, it } from 'vitest';
import { isEmailLink, partsOf, readsSame, withPart, withPartInOutlook } from '../email-words';

const texts = (html: string) => partsOf(html).map((p) => p.text);
const only = (html: string) => partsOf(html)[0]!;
/** Types a text into a piece one letter at a time, as a field does. */
const typeInto = (html: string, id: string, text: string) => [...text].reduce((out, _ch, i) => withPart(out, id, { text: text.slice(0, i + 1) }), html);

const PAGE = `<!DOCTYPE html>
<html><head><title>Not this</title><style>p{color:red}</style></head>
<body>
  <!-- preheader -->
  <div style="display:none;max-height:0">A look at the app.&#8203;&#65279;&nbsp;&zwnj;&nbsp;</div>
  <table><tr><td style="height:3px">&nbsp;</td></tr>
    <tr><td><h1 style="margin:0">Your team,<br />in one place</h1></td></tr>
    <tr><td><p class="x">Hi Coach {last_name|},</p>
      <p>Players enter <strong>their <em>own</em> rounds</strong> &amp; you
         see them. <a href="https://example.edu/a?x=1&amp;y=2">Read more</a> or reply.</p></td></tr>
    <tr><td><span>&#8734;</span></td><td><!--[if mso]><b>Outlook only</b><![endif]--><a href='https://example.edu/demo' style="padding:14px 28px">Open the demo&nbsp;&rarr;</a></td></tr>
    <tr><td><script>var a = "<p>no</p>";</script><p>12 Main Street &middot; <a href="{unsubscribe_url}">Unsubscribe</a></p></td></tr>
  </table>
</body></html>`;

describe('partsOf', () => {
  it('reads a whole email in order, and nothing that is not words', () => {
    expect(partsOf(PAGE).map(({ kind, text, href }) => [kind, text, href])).toEqual([
      ['preview', 'A look at the app.', undefined],
      ['text', 'Your team,\nin one place', undefined],
      ['text', 'Hi Coach {last_name|},', undefined],
      ['text', 'Players enter their own rounds & you see them. Read more or reply.', undefined],
      ['link', 'Read more', 'https://example.edu/a?x=1&y=2'],
      ['button', 'Open the demo →', 'https://example.edu/demo'],
      ['text', '12 Main Street · Unsubscribe', undefined],
      ['link', 'Unsubscribe', '{unsubscribe_url}'],
    ]);
    expect(partsOf(PAGE).filter((p) => p.heading).map((p) => p.text)).toEqual(['Your team,\nin one place']);
  });
  it('says which paragraph a link is in', () => {
    const parts = partsOf(PAGE);
    expect(parts.find((p) => p.text === 'Read more')?.inside).toBe(parts.find((p) => p.text.startsWith('Players'))?.id);
    expect(parts.find((p) => p.kind === 'button')).not.toHaveProperty('inside');
  });
  it('keeps two buttons in one cell apart, and splits at a picture', () => {
    expect(texts('<td><a href="https://a.edu" style="display:inline-block">One</a> <a href="https://b.edu" class="btn">Two</a></td>')).toEqual(['One', 'Two']);
    expect(texts('<p>Before <img src="x.png" alt=""> after</p>')).toEqual(['Before', 'after']);
  });
  it('has nothing for an email without words', () => {
    expect(partsOf('')).toEqual([]);
    expect(partsOf('<table><tr><td>&nbsp;</td><td>→</td></tr></table>')).toEqual([]);
  });
  it('reads broken HTML without hanging or throwing', () => {
    expect(texts('<p>5 < 6 and <b>bold')).toEqual(['5 < 6 and bold']);
    expect(texts('Hello <a href="x')).toEqual(['Hello <a href="x']);
    expect(texts('</td></strong><p>Fine</p><!-- never closed')).toEqual(['Fine']);
  });
});

describe('withPart', () => {
  it('gives back the same bytes for the same words', () => {
    for (const p of partsOf(PAGE)) expect(withPart(PAGE, p.id, { text: p.text, href: p.href })).toBe(PAGE);
  });
  it('changes only the letters that changed, and keeps every tag', () => {
    const p = partsOf(PAGE).find((x) => x.text.startsWith('Players'))!;
    const next = withPart(PAGE, p.id, { text: p.text.replace('own rounds', 'own practice rounds') });
    expect(next).toBe(PAGE.replace('<em>own</em> rounds', '<em>own</em> practice rounds'));
  });
  it('keeps the tags in words that are replaced', () => {
    const html = '<p>See <strong>this <em>old</em> thing</strong> here.</p>';
    const next = withPart(html, only(html).id, { text: 'Look here.' });
    expect(only(next).text).toBe('Look here.');
    for (const tag of ['<strong>', '<em>', '</em>', '</strong>']) expect(next).toContain(tag);
  });
  it('escapes what is typed, and keeps the details a coach’s email fills in', () => {
    const html = '<p>Hello there</p>';
    const next = withPart(html, only(html).id, { text: 'Hi {first_name}, <b>R&D</b> at {school|your school}' });
    expect(next).toBe('<p>Hi {first_name}, &lt;b&gt;R&amp;D&lt;/b&gt; at {school|your school}</p>');
    expect(only(next).text).toBe('Hi {first_name}, <b>R&D</b> at {school|your school}');
  });
  it('never makes a tag or an entity out of a bare sign and what is typed after it', () => {
    for (const [html, text] of [['<p>5 < b</p>', '5 <b'], ['<p>Q& A</p>', 'Q&lt; A']] as const) {
      expect(only(withPart(html, only(html).id, { text })).text).toBe(text);
    }
  });
  it('writes a line break as one', () => {
    const html = '<p>One<br />Two</p>';
    expect(withPart(html, only(html).id, { text: 'One\n\nand\nTwo' })).toBe('<p>One<br /><br>and<br>Two</p>');
    expect(only(withPart(html, only(html).id, { text: 'One Two' })).text).toBe('One Two');
  });
  it('puts a new word after a link beside it, and finishes the link’s own word inside it', () => {
    const html = '<p>See <a href="https://example.edu">the demo</a></p>';
    expect(withPart(html, only(html).id, { text: 'See the demo today' })).toBe('<p>See <a href="https://example.edu">the demo</a> today</p>');
    expect(withPart(html, only(html).id, { text: 'See the demos' })).toBe('<p>See <a href="https://example.edu">the demos</a></p>');
  });
  it('takes several edits in a row, with the ids it gave at first', () => {
    let html = PAGE;
    const first = partsOf(PAGE);
    for (const p of first.filter((x) => !x.inside)) html = withPart(html, p.id, { text: `${p.text}\nand more` });
    html = withPart(html, first.find((p) => p.text === 'Read more')!.id, { href: 'https://example.edu/b' });
    const now = partsOf(html);
    expect(now.map((p) => p.id)).toEqual(first.map((p) => p.id));
    expect(now.filter((p) => !p.inside).map((p) => p.text)).toEqual(first.filter((p) => !p.inside).map((p) => `${p.text}\nand more`));
    expect(now.find((p) => p.text === 'Read more')?.href).toBe('https://example.edu/b');
  });
  it('lets a piece be cleared and written again, letter by letter', () => {
    for (const { id } of partsOf(PAGE)) {
      const cleared = withPart(PAGE, id, { text: '' });
      expect(partsOf(cleared).find((p) => p.id === id)?.text).toBe('');
      const again = typeInto(cleared, id, '- New words, twice  over');
      expect(partsOf(again).find((p) => p.id === id)?.text).toBe('- New words, twice over');
      expect(again).not.toContain('<!--helm');
    }
  });
  it('changes a link’s address, whatever its quotes', () => {
    const to = 'https://example.edu/new?a=1&b=it\'s';
    for (const open of ['<a class="x" href="https://example.edu">', "<a href='https://example.edu'>", '<a href=https://example.edu>']) {
      const html = `<p>${open}Go</a></p>`;
      const next = withPart(html, only(html).id, { href: to });
      expect(only(next)).toMatchObject({ kind: 'link', text: 'Go', href: to });
      expect(next).toContain('a=1&amp;b=it&#39;s');
    }
  });
  it('refuses an address that is not https, mailto or a link of ours, and changes nothing', () => {
    const button = partsOf(PAGE).find((p) => p.kind === 'button')!;
    for (const href of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'http://example.edu', '//example.edu', '', 'https://', '{name}', '{school|javascript:x}']) {
      expect(isEmailLink(href)).toBe(false);
      expect(withPart(PAGE, button.id, { text: 'New', href })).toBe(PAGE);
    }
    for (const href of ['https://example.edu/a?ref={email}', 'mailto:sam@example.edu', '{unsubscribe_url}']) {
      expect(partsOf(withPart(PAGE, button.id, { href })).find((p) => p.id === button.id)?.href).toBe(href);
    }
  });
  it('does nothing for a piece that is not there', () => {
    expect(withPart(PAGE, 'p999', { text: 'x' })).toBe(PAGE);
  });
});

describe('withPartInOutlook', () => {
  const twice = `<td><!--[if mso]><v:roundrect href="https://example.edu/a?x=1&amp;y=2" fillcolor="#15803D"><w:anchorlock/><center style="color:#fff">Open it &rarr;</center></v:roundrect><![endif]-->
    <!--[if !mso]><!-- --><a href="https://example.edu/a?x=1&amp;y=2" style="padding:9px">Open it&nbsp;&#8594;</a><!--<![endif]--></td>`;
  const { id } = only(twice);

  it('changes both copies of a button, through an empty one', () => {
    let html = withPartInOutlook(twice, id, { href: 'https://example.edu/b' });
    html = withPartInOutlook(html, id, { text: '' });
    html = withPartInOutlook(html, id, { text: 'Look <in>' });
    expect(html.split('href="https://example.edu/b"')).toHaveLength(3);
    expect(html.split('Look &lt;in&gt;')).toHaveLength(3);
    expect(html).not.toContain('Open it');
    expect(partsOf(html)).toHaveLength(1);
  });
  it('leaves that copy alone in withPart, and where it says something else', () => {
    expect(withPart(twice, id, { text: 'Look' })).toContain('Open it &rarr;');
    const other = twice.replace('Open it &rarr;', 'Something else');
    expect(withPartInOutlook(other, id, { text: 'Look' })).toBe(withPart(other, id, { text: 'Look' }));
  });
});

it('readsSame closes up spaces the way an email does', () => {
  expect(readsSame('Hello  there ', 'Hello there')).toBe(true);
  expect(readsSame('Hello\n there', 'Hello there')).toBe(false);
});
