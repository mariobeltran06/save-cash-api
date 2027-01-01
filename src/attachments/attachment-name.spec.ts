import { attachmentName } from './attachment-name.js';

describe('attachmentName', () => {
  it.each([
    ['recibo.pdf', 'application/pdf', 'recibo.pdf'],
    ['foto.jpeg', 'image/jpeg', 'foto.jpeg'],
    ['foto.jpg', 'image/jpeg', 'foto.jpg'],
    ['foto.png', 'image/jpeg', 'foto.png.jpg'],
    ['recibo.html', 'application/pdf', 'recibo.html.pdf'],
    [' re\r\ncibo\0.pdf ', 'application/pdf', 'recibo.pdf'],
    ['', 'image/png', 'comprobante.png'],
    // Uploads never get here with another type: it has no extension to add.
    ['notas.txt', 'text/plain', 'notas.txt'],
  ])('turns %j of type %s into %s', (original, type, expected) => {
    expect(attachmentName(original, type)).toBe(expected);
  });

  it('shortens a long name but keeps its extension', () => {
    const name = attachmentName(`${'a'.repeat(300)}.pdf`, 'application/pdf');

    expect(name).toBe(`${'a'.repeat(251)}.pdf`);
  });
});
