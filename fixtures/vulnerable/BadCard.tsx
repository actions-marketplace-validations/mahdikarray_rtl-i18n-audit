export function BadCard() {
  const re = /\bمرحبا\b/u;
  return (
    <div className="ml-4 pr-2 left-0 text-left border-l-2 rounded-r-md rtl:mr-1" data-ok={re.test('x')}>
      <span className="md:mr-3 hover:pl-4 origin-left float-right">Hello</span>
    </div>
  );
}
