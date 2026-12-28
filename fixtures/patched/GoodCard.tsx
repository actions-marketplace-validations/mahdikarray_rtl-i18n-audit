export function GoodCard() {
  const re = /مرحبا/u;
  return (
    <div className="ms-4 pe-2 start-0 text-start border-s-2 rounded-e-md rtl:mr-1" data-ok={re.test('x')}>
      <span className="md:me-3 hover:ps-4 origin-start float-end">Hello</span>
    </div>
  );
}
