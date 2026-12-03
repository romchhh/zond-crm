import writeXlsxFile, { type SheetData } from "write-excel-file";
import { clientContacts } from "./clients";
import { type Row } from "./model";

export function clientWorkbook(clients: Row[]) {
  const columns = [
    ["Клиент", 28],
    ["Контактное лицо", 26],
    ["Телефон", 23],
    ["Email", 36],
    ["Ссылка на компанию", 46],
    ["Ссылка на проект", 46],
    ["Заметки", 45],
    ["Исходный контакт", 36],
  ] as const;
  const data: SheetData = [
    columns.map(([value]) => ({
      value,
      type: String,
      fontWeight: "bold",
      backgroundColor: "#FBEBDD",
    })),
  ];
  for (const client of clients) {
    const { contactPerson, phone, email } = clientContacts(client);
    const values = [
      client.name,
      contactPerson,
      phone,
      email,
      client.companyUrl,
      client.projectUrl,
      client.notes,
      client.contact,
    ];
    data.push(
      values.map((value) => ({ type: String, value: String(value ?? "") })),
    );
  }
  return writeXlsxFile(data, {
    sheet: "Клиенты",
    stickyRowsCount: 1,
    columns: columns.map(([, width]) => ({ width })),
  });
}
