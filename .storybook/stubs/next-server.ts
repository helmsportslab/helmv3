export class NextRequest extends Request {
  nextUrl = new URL(this.url);
}
export class NextResponse extends Response {
  static override json(body: unknown, init?: ResponseInit) { return new NextResponse(JSON.stringify(body), init); }
  static override redirect(url: string | URL) { return new NextResponse(null, { status: 307, headers: { location: String(url) } }); }
  static next() { return new NextResponse(null); }
  static rewrite() { return new NextResponse(null); }
}
export const after = () => {};
export const connection = async () => {};
export const userAgent = () => ({ isBot: false, device: {}, browser: {}, os: {}, ua: navigator.userAgent });
