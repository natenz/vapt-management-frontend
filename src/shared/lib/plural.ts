/** "1 project", "2 projects". Bentuk jamak tak beraturan diberikan lewat argumen ketiga. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
