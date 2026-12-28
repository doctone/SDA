const RealDate = globalThis.Date;
const offset = RealDate.parse(process.env.CLOCK_STARTS_AT) - RealDate.now();

class MovedDate extends RealDate {
  constructor(...args) {
    super(...(args.length === 0 ? [RealDate.now() + offset] : args));
  }

  static now() {
    return RealDate.now() + offset;
  }

  static UTC = RealDate.UTC;
  static parse = RealDate.parse;
}

globalThis.Date = MovedDate;
