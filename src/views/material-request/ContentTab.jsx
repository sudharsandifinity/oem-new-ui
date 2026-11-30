import { Fragment, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import { useLookup } from '../../context/LookupContext';
import { getItems } from '../../store/slices/itemSlice';
import RequestorSelectModal from './RequestorSelectModal';
import UoMSelectModal from './UoMSelectModal';
import AppDatePicker from 'ui-component/AppDatePicker';
import { getWarehouses } from '../../store/slices/warehouseSlice';
import {
  buildChildRow,
  fetchHasChildren,
  emptyRow,
  withTrailingEmptyRow,
  withTrailingChildSlot,
  withTrailingBomChildPicker,
  resolveDefaultWarehouse
} from './mrHelpers';

const TABLE_COLUMNS = [
  { key: 'seq', label: '#', width: 50 },
  { key: 'BOMLineNum', label: 'BOM Line', width: 90 },
  { key: 'ItemCode', label: 'Item Code', width: 170 },
  { key: 'ItemDescription', label: 'Description', width: 180 },
  { key: 'FullDescription', label: 'Full Description', width: 180 },
  { key: 'Quantity', label: 'Required Quantity', width: 150 },
  { key: 'ApprovedQuantity', label: 'Approved Quantity', width: 150 },
  { key: 'UoMCode', label: 'UOM', width: 120 },
  { key: 'BOMQty', label: 'BOM Qty', width: 100 },
  { key: 'BOMOpenQty', label: 'BOM Open Qty', width: 120 },
  { key: 'MROpenQty', label: 'MR Open Qty', width: 120 },
  { key: 'WarehouseCode', label: 'Warehouse', width: 130 },
  { key: 'ProjectCode', label: 'Project', width: 130 },
  { key: 'IssuedQty', label: 'Issued Qty', width: 100 },
  // { key: 'InStock',      label: 'In Stock',     width: 100 },
  { key: 'RequiredDate', label: 'Required Date', width: 150 },
  { key: 'Remark', label: 'Remark', width: 160 }
];

const DISABLED_COLS = new Set([
  'BOMLineNum',
  'BOMQty',
  'BOMOpenQty',
  'MROpenQty',
  'ProjectCode',
  'IssuedQty',
  'InStock',
  'ApprovedQuantity'
]);

export default function MRContentTab({
  data,
  setData,
  rows,
  setRows,
  readOnly = false,
  canEditApprovedQty = false,
  isBOM = false,
  allowBomRowDelete = false,
  netBomOpenQty = false
}) {
  const dispatch = useDispatch();
  const { openLookup } = useLookup();
  const { items, loading: itemsLoading } = useSelector((s) => s.item);
  const { user } = useSelector((s) => s.auth);
  const { warehouses, loading: warehousesLoading } = useSelector((s) => s.warehouse);
  const defaultWarehouse = resolveDefaultWarehouse(warehouses);
  const [requestorModalOpen, setRequestorModalOpen] = useState(false);

  useEffect(() => {
    if (!readOnly && !warehousesLoading && !(warehouses || []).length) dispatch(getWarehouses());
  }, [dispatch, readOnly]);

  useEffect(() => {
    if (readOnly || !defaultWarehouse) return;
    const needsDefault = (r) => String(r.ItemCode ?? '').trim() && !String(r.WarehouseCode ?? '').trim();
    if (!(rows || []).some(needsDefault)) return;
    setRows((prev) => prev.map((r) => (needsDefault(r) ? { ...r, WarehouseCode: defaultWarehouse } : r)));
  }, [rows, defaultWarehouse, readOnly, setRows]);
  const [uomModalOpen, setUomModalOpen] = useState(false);
  const [activeUomRowId, setActiveUomRowId] = useState(null);

  const updateRow = (id, field, value) => {
    setRows((prev) => {
      const updated = prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, [field]: value };
        return next;
      });

      if (field !== 'ItemCode' && field !== 'Quantity') return updated;
      return isBOM ? updated : withTrailingEmptyRow(updated);
    });
  };

  const deleteRow = (id) => {
    setRows((prev) => prev.filter((r) => r.id !== id && r.ParentRowId !== id));
  };

  const handleOpenItemLookup = (rowId) => {
    const row = rows.find((r) => r.id === rowId);

    // Combined BOM child picker: choose from all the BOM's parents' children at once,
    // and auto-stamp the chosen child's parent BOM line.
    if (row?.IsBomChildPicker) {
      openLookup({
        type: 'bomChild',
        loadParams: row.BomParentCodes,
        onSelect: (item) => {
          setRows((prev) => {
            const bomLine = row.BomParentLineMap?.[item.U_HLB_ParItm] ?? '';
            const updated = prev.map((r) =>
              r.id === rowId
                ? {
                    ...r,
                    ItemCode: item.ItemCode || '',
                    ItemDescription: item.ItemName || item.ItemDescription || '',
                    BOMLineNum: bomLine
                  }
                : r
            );
            return withTrailingBomChildPicker(updated);
          });
        }
      });
      return;
    }

    if (row?.IsChildRow) {
      openLookup({
        type: 'itemChild',
        loadParams: row.ParentItemCode,
        onSelect: (item) => {
          updateRow(rowId, 'ItemCode', item.ItemCode || '');
          updateRow(rowId, 'ItemDescription', item.ItemName || item.ItemDescription || '');
          setRows((prev) => withTrailingChildSlot(prev, rowId));
        }
      });
      return;
    }
    if (isBOM && row?.IsBOMRow) return;

    openLookup({
      type: 'item',
      onSelect: async (item) => {
        updateRow(rowId, 'ItemCode', item.ItemCode || '');
        updateRow(rowId, 'ItemDescription', item.ItemName || item.ItemDescription || '');
        setRows((prev) => prev.filter((r) => r.ParentRowId !== rowId));
        if (item.ItemCode && (await fetchHasChildren(dispatch, item.ItemCode))) {
          setRows((prev) => {
            const idx = prev.findIndex((r) => r.id === rowId);
            if (idx === -1) return prev;
            const parent = prev[idx];
            return [
              ...prev.slice(0, idx + 1),
              buildChildRow({ id: rowId, ItemCode: item.ItemCode, BOMLineNum: parent.BOMLineNum }),
              ...prev.slice(idx + 1)
            ];
          });
        }
      }
    });
  };

  const handleOpenUomLookup = (rowId) => {
    if (!items.length) dispatch(getItems());
    setActiveUomRowId(rowId);
    setUomModalOpen(true);
  };

  const handleUomSelect = (uom) => {
    updateRow(activeUomRowId, 'UoMCode', uom.Code || '');
    setUomModalOpen(false);
  };

  const activeUomRow = rows.find((r) => r.id === activeUomRowId);
  const activeUomItem = items.find((i) => i.ItemCode === activeUomRow?.ItemCode);

  const handleOpenWarehouseLookup = (rowId) => {
    openLookup({
      type: 'warehouse',
      onSelect: (whs) => {
        updateRow(rowId, 'WarehouseCode', whs.WarehouseCode || whs.WhsCode || '');
      }
    });
  };
  const handleOpenUOMLookup = (rowId) => {
    openLookup({
      type: 'UOM',
      onSelect: (uom) => {
        updateRow(rowId, 'Code', uom.Code || uom.Code || '');
      }
    });
  };

  const handleRequestorSelect = ({ code, name, deptId = '', deptName = '' }) => {
    setData((prev) => ({ ...prev, ReqCode: code, RequestorName: name, DeptId: deptId, Department: deptName }));
  };

  const liveBomOpenQty = (row) => {
    const available = row.BOMAvailable === '' || row.BOMAvailable == null ? NaN : Number(row.BOMAvailable);
    if (!Number.isFinite(available)) return row.BOMOpenQty ?? '';
    const requested = Number(row.Quantity);
    return available - (Number.isFinite(requested) ? requested : 0);
  };

  const renderCell = (row, col) => {
    const approvedQtyEditable = col.key === 'ApprovedQuantity' && canEditApprovedQty;
    const isDisabled = approvedQtyEditable ? false : readOnly || DISABLED_COLS.has(col.key);

    if (netBomOpenQty && col.key === 'BOMOpenQty') {
      const remaining = liveBomOpenQty(row);
      const isNegative = remaining !== '' && Number(remaining) < 0;
      return <TextField size="small" fullWidth value={remaining} disabled error={isNegative} sx={{ minWidth: col.width - 20 }} />;
    }

    if (col.key === 'Quantity') {
      return (
        <TextField
          size="small"
          fullWidth
          type="number"
          value={row.Quantity || ''}
          disabled={readOnly || canEditApprovedQty}
          onChange={(e) => updateRow(row.id, 'Quantity', e.target.value)}
          sx={{ minWidth: 80 }}
        />
      );
    }

    if (col.key === 'ApprovedQuantity') {
      return (
        <TextField
          size="small"
          fullWidth
          type="number"
          value={row.ApprovedQuantity ?? ''}
          disabled={isDisabled}
          onChange={(e) => updateRow(row.id, 'ApprovedQuantity', e.target.value)}
          sx={{ minWidth: 80 }}
        />
      );
    }

    if (col.key === 'RequiredDate') {
      return (
        <AppDatePicker
          size="small"
          value={row.RequiredDate || ''}
          disabled={readOnly}
          onChange={(val) => updateRow(row.id, 'RequiredDate', val)}
          sx={{ minWidth: col.width - 20 }}
        />
      );
    }

    if (col.key === 'ItemCode') {
      const itemDisabled = isDisabled || (isBOM && row.IsBOMRow);
      return (
        <Box>
          <TextField
            size="small"
            fullWidth
            value={row.ItemCode || ''}
            disabled={itemDisabled}
            sx={{ minWidth: 110 }}
            InputProps={{
              readOnly: true,
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton size="small" disabled={itemDisabled} onClick={() => handleOpenItemLookup(row.id)}>
                    <SearchIcon sx={{ fontSize: 16, color: itemDisabled ? 'text.disabled' : '#2196f3' }} />
                  </IconButton>
                </InputAdornment>
              )
            }}
          />
        </Box>
      );
    }

    if (col.key === 'WarehouseCode') {
      return (
        <TextField
          size="small"
          fullWidth
          value={row.WarehouseCode || ''}
          disabled={readOnly}
          sx={{ minWidth: 110 }}
          InputProps={{
            readOnly: true,
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" disabled={readOnly} onClick={() => handleOpenWarehouseLookup(row.id)}>
                  <SearchIcon sx={{ fontSize: 16, color: readOnly ? 'text.disabled' : '#2196f3' }} />
                </IconButton>
              </InputAdornment>
            )
          }}
        />
      );
    }

    if (col.key === 'UoMCode') {
      return (
        <TextField
          size="small"
          fullWidth
          value={row.UoMCode || ''}
          disabled={readOnly}
          sx={{ minWidth: 110 }}
          InputProps={{
            readOnly: true,
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" disabled={readOnly} onClick={() => handleOpenUomLookup(row.id)}>
                  <SearchIcon sx={{ fontSize: 16, color: readOnly ? 'text.disabled' : '#2196f3' }} />
                </IconButton>
              </InputAdornment>
            )
          }}
        />
      );
    }

    if (col.key === 'ProjectCode') {
      return (
        <TextField
          size="small"
          fullWidth
          value={row.ProjectCode || ''}
          disabled
          sx={{ minWidth: 110 }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" disabled>
                  <SearchIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
                </IconButton>
              </InputAdornment>
            )
          }}
        />
      );
    }
 if (col.key === 'UoMCode') {
      return (
        <TextField
          size="small"
          fullWidth
          value={row.Code || ''}
          
          sx={{ minWidth: 110 }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton size="small" disabled={readOnly} onClick={() => handleOpenUOMLookup(row.id)}>
                  <SearchIcon sx={{ fontSize: 16, color: readOnly ? 'text.disabled' : '#2196f3' }} />
                </IconButton>
              </InputAdornment>
            )
          }}
        />
      );
    }
    const field = (
      <TextField
        size="small"
        fullWidth
        value={row[col.key] ?? ''}
        disabled={isDisabled}
        onChange={(e) => !isDisabled && updateRow(row.id, col.key, e.target.value)}
        sx={{ minWidth: col.width - 20 }}
      />
    );

    if (readOnly && col.key === 'FullDescription' && row[col.key]) {
      return (
        <Tooltip title={row[col.key]} placement="top" arrow>
          <span style={{ display: 'block', width: '100%' }}>{field}</span>
        </Tooltip>
      );
    }

    if (readOnly && col.key === 'ItemDescription' && row[col.key]) {
      return (
        <Tooltip title={row[col.key]} placement="top" arrow>
          <span style={{ display: 'block', width: '100%' }}>{field}</span>
        </Tooltip>
      );
    }

    return field;
  };

  return (
    <Box>
      <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 480, borderRadius: 2 }}>
        <Table stickyHeader size="small">
          <TableHead>
            <TableRow>
              {TABLE_COLUMNS.map((col) => (
                <TableCell
                  key={col.key}
                  sx={{
                    minWidth: col.width,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    backgroundColor: 'grey.100'
                  }}
                >
                  {col.label}
                </TableCell>
              ))}
              {!readOnly && <TableCell sx={{ minWidth: 80, backgroundColor: 'grey.100', fontWeight: 700 }}>Remove</TableCell>}
            </TableRow>
          </TableHead>

          <TableBody>
            {rows.map((row, index) => {
              const showTitle = row.Title && row.Title !== (index > 0 ? rows[index - 1].Title || '' : '');
              const colCount = TABLE_COLUMNS.length + (readOnly ? 0 : 1);
              return (
                <Fragment key={row.id}>
                  {showTitle && (
                    <TableRow>
                      <TableCell
                        colSpan={colCount}
                        sx={{ fontWeight: 700, backgroundColor: '#e8f5e9', color: 'text.primary', whiteSpace: 'nowrap' }}
                      >
                        {row.Title}
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow hover sx={row.IsChildRow ? { backgroundColor: 'action.hover' } : undefined}>
                    <TableCell>{index + 1}</TableCell>
                    {TABLE_COLUMNS.slice(1).map((col) => (
                      <TableCell key={col.key}>{renderCell(row, col)}</TableCell>
                    ))}
                    {!readOnly && (
                      <TableCell align="center">
                        <IconButton
                          color="error"
                          size="small"
                          disabled={isBOM && row.IsBOMRow && !allowBomRowDelete}
                          onClick={() => deleteRow(row.id)}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    )}
                  </TableRow>
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <Box sx={{ mt: 3, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'stretch' }}>
        <Box sx={{ flex: '0 0 50%', minWidth: 260 }}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, height: '100%' }}>
            <Typography variant="h5" sx={{ mb: 2.5 }}>
              Requestor Details
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Box sx={{ display: 'flex', gap: 2 }}>
                <FormControl size="small" sx={{ minWidth: 150 }} disabled={readOnly}>
                  <InputLabel>Requestor Type</InputLabel>
                  <Select
                    label="Requestor Type"
                    value={data?.RequestorType || 'User'}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        RequestorType: e.target.value,
                        ReqCode: '',
                        RequestorName: '',
                        Department: ''
                      }))
                    }
                  >
                    <MenuItem value="User">User</MenuItem>
                    <MenuItem value="Employee">Employee</MenuItem>
                  </Select>
                </FormControl>

                <TextField
                  size="small"
                  label="Requestor Code"
                  value={data?.ReqCode || ''}
                  disabled={readOnly}
                  sx={{ flex: 1 }}
                  InputProps={{
                    readOnly: true,
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton size="small" disabled={readOnly} onClick={() => setRequestorModalOpen(true)}>
                          <PersonSearchIcon sx={{ fontSize: 18, color: readOnly ? 'text.disabled' : '#2196f3' }} />
                        </IconButton>
                      </InputAdornment>
                    )
                  }}
                />
              </Box>

              <TextField size="small" fullWidth label="Requestor Name" value={data?.RequestorName || ''} disabled />

              <TextField size="small" fullWidth label="Department" value={data?.Department || ''} disabled />
            </Box>
          </Paper>
        </Box>

        <Box sx={{ flex: 1, minWidth: 200 }}>
          <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, height: '100%' }}>
            <Typography variant="h5" sx={{ mb: 2.5 }}>
              Additional Information
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                fullWidth
                size="small"
                label="Prepared By"
                value={data?.PreparedBy || [user?.first_name, user?.last_name].filter(Boolean).join(' ') || ''}
                disabled
              />
              <TextField
                fullWidth
                multiline
                rows={4}
                size="small"
                label="Remarks"
                value={data?.Remark || ''}
                disabled={readOnly}
                onChange={(e) => setData((prev) => ({ ...prev, Remark: e.target.value }))}
              />
            </Box>
          </Paper>
        </Box>
      </Box>

      <RequestorSelectModal
        open={requestorModalOpen}
        onClose={() => setRequestorModalOpen(false)}
        onSelect={handleRequestorSelect}
        requestorType={data?.RequestorType || 'User'}
      />

      <UoMSelectModal
        open={uomModalOpen}
        onClose={() => setUomModalOpen(false)}
        onSelect={handleUomSelect}
        uomList={activeUomItem?.OEM?.UOM || []}
        loading={itemsLoading}
        itemSelected={!!activeUomRow?.ItemCode}
      />
    </Box>
  );
}

export { emptyRow } from './mrHelpers';
