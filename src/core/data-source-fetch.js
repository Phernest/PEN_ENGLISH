export async function fetchDataFile(name) {
  const res = await fetch(`./data/${name}.json`);
  if (!res.ok) throw new Error(`Không thể tải dữ liệu ${name}.json (HTTP ${res.status})`);
  return res.json();
}
