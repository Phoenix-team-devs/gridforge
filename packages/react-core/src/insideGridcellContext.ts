import React from 'react';

/**
 * `true` inside the custom `renderCell` shell, which already is the
 * `role="gridcell"`. A `BaseCell` rendered there (a public `ReadOnlyCell` / `EditableCell` returned
 * from `renderCell`) does not add a second, nested gridcell.
 */
export const InsideGridcellContext = React.createContext(false);
