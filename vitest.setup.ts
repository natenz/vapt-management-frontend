import "@testing-library/jest-dom/vitest";

// jsdom tidak menghitung tata letak; editor teks berformat (ProseMirror) menanyakannya tiap kali kursor pindah.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
document.elementFromPoint = () => null;
