import React from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  TextField,
  FormControlLabel,
  Checkbox,
  Chip,
  CircularProgress,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Divider,
  Button,
  Typography
} from '@mui/material';
import { ALL_SCRIPT_STATUSES, SCRIPT_STATUS_LABELS } from '../utils/baizeApi';

/**
 * Dialog component for searching and selecting a script from the Baize system.
 *
 * @param {Object} props - Component props
 * @param {boolean} props.open - Whether the dialog is open
 * @param {function} props.onClose - Handler for closing the dialog
 * @param {function} props.onConfirm - Handler for confirming the selection
 * @param {Array} props.scripts - List of script objects to display
 * @param {boolean} props.loading - Whether the scripts are currently loading
 * @param {string} props.searchTerm - Current search input value
 * @param {function} props.onSearchChange - Handler for search input changes
 * @param {Object} props.selectedScript - Currently selected script object
 * @param {function} props.onSelectScript - Handler for selecting a script
 * @param {boolean} props.syncTextEnabled - Value of the sync text checkbox
 * @param {function} props.onSyncTextChange - Handler for sync text checkbox changes
 * @param {string[]} props.statusFilter - 当前选中的话术状态列表（六个状态的子集）
 * @param {function} props.onStatusFilterChange - 状态筛选变化回调，传入新的状态数组
 */
const ScriptSelectionDialog = ({
  open,
  onClose,
  onConfirm,
  scripts,
  loading,
  searchTerm,
  onSearchChange,
  selectedScript,
  onSelectScript,
  syncTextEnabled,
  onSyncTextChange,
  statusFilter,
  onStatusFilterChange
}) => {
  // 切换某个话术状态的选中状态
  const handleToggleStatus = (status) => {
    const next = statusFilter.includes(status)
      ? statusFilter.filter(s => s !== status)
      : [...statusFilter, status];
    onStatusFilterChange(next);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle>选择话术导入</DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 2, mt: 1 }}>
          <TextField
            fullWidth
            size="small"
            label="搜索话术名称"
            value={searchTerm}
            onChange={onSearchChange}
            placeholder="输入关键词筛选..."
          />
          {/* 按六个话术状态筛选拉取范围 */}
          <Box sx={{ mt: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary">状态筛选</Typography>
              <Button
                size="small"
                sx={{ minWidth: 0, p: 0, fontSize: '0.75rem' }}
                onClick={() => onStatusFilterChange([...ALL_SCRIPT_STATUSES])}
              >
                全选
              </Button>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.5 }}>
              {ALL_SCRIPT_STATUSES.map(status => {
                const selected = statusFilter.includes(status);
                return (
                  <Chip
                    key={status}
                    size="small"
                    clickable
                    label={SCRIPT_STATUS_LABELS[status] || status}
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => handleToggleStatus(status)}
                  />
                );
              })}
            </Box>
          </Box>
          <FormControlLabel
            control={
              <Checkbox
                checked={syncTextEnabled}
                onChange={onSyncTextChange}
              />
            }
            label="同步文本内容"
          />
        </Box>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : statusFilter.length === 0 ? (
          // 未选择任何状态时提示，避免展示误导性的空列表
          <Typography sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>
            请至少选择一个话术状态
          </Typography>
        ) : (
          <List sx={{ pt: 0, maxHeight: '400px', overflow: 'auto' }}>
            {scripts.filter(s => s.scriptName.toLowerCase().includes(searchTerm.toLowerCase())).length > 0 ? (
              scripts
                .filter(s => s.scriptName.toLowerCase().includes(searchTerm.toLowerCase()))
                .sort((a, b) => {
                  // Sort selected script to top if exists
                  if (selectedScript) {
                    if (a.id === selectedScript.id) return -1;
                    if (b.id === selectedScript.id) return 1;
                  }
                  return 0; // Keep original order otherwise
                })
                .map((script) => (
                  <Box key={script.id}>
                    <ListItem disablePadding>
                      <ListItemButton
                        onClick={() => onSelectScript(script)}
                        selected={selectedScript && selectedScript.id === script.id}
                      >
                        <ListItemText
                          primary={script.scriptName}
                          secondary={`ID: ${script.id} | Industry: ${script.primaryIndustry}`}
                        />
                        {/* 后端若返回话术状态则展示对应中文标签 */}
                        {script.status && (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={SCRIPT_STATUS_LABELS[script.status] || script.status}
                          />
                        )}
                      </ListItemButton>
                    </ListItem>
                    <Divider />
                  </Box>
                ))
            ) : (
              <Typography sx={{ p: 2, textAlign: 'center', color: 'text.secondary' }}>
                没有找到匹配的话术
              </Typography>
            )}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>取消</Button>
        <Button onClick={onConfirm} variant="contained" disabled={!selectedScript}>
          确定
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ScriptSelectionDialog;
