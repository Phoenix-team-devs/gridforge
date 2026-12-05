import { useRef, useState } from 'react';
import { GridForge } from '@gridforge/react';

const columns = [
  { id: 'name', accessorKey: 'name', header: 'Name', size: 160 },
  { id: 'city', accessorKey: 'city', header: 'City', size: 140 },
  {
    id: 'age',
    accessorKey: 'age',
    header: 'Age',
    size: 80,
    meta: { format: { type: 'number', precision: 0 } },
  },
];

const initialRows = [
  { name: 'Ada Lovelace', city: 'London', age: 36 },
  { name: 'Grace Hopper', city: 'New York', age: 85 },
  { name: 'Alan Turing', city: 'Manchester', age: 41 },
];

export function App() {
  const [rows, setRows] = useState(initialRows);
  const gridRef = useRef(null);

  return (
    <main style={{ fontFamily: 'system-ui', padding: 24 }}>
      <h1>GridForge Community</h1>
      <p>Double-click a cell to edit. Click a header to sort.</p>
      <button onClick={() => gridRef.current?.export({ format: 'csv', fileName: 'people' })}>
        Export CSV
      </button>
      <div style={{ height: 240, marginTop: 12 }}>
        <GridForge
          ref={gridRef}
          rows={rows}
          columns={columns}
          getCellValue={(rowIndex, columnId) => rows[rowIndex]?.[columnId]}
          onCellChange={(rowIndex, columnId, value) =>
            setRows((prev) =>
              prev.map((row, i) => (i === rowIndex ? { ...row, [columnId]: value } : row))
            )
          }
          isCellEditable={() => true}
          config={{
            editing: {
              enabled: true,
              mode: 'inline',
              activation: ['double-click', 'enter', 'typing'],
            },
          }}
        />
      </div>
    </main>
  );
}
