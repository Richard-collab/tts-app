// src/components/ChangelogDialog.jsx
// 更新日志弹窗：展示所有历史版本的更新内容（按版本倒序，最新在最前）
import {
  Button, Dialog, DialogTitle, DialogContent, DialogActions,
  Typography, Box, Chip, List, ListItem, ListItemIcon, ListItemText, Divider
} from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';
import { updateHistory } from '../constants/updateInfo';

/**
 * @param {boolean} open 是否显示
 * @param {Function} onClose 关闭回调
 */
function ChangelogDialog({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <HistoryIcon color="primary" />
        更新日志
      </DialogTitle>
      <DialogContent dividers>
        {updateHistory.map((release, idx) => (
          <Box key={release.version} sx={{ mb: idx === updateHistory.length - 1 ? 0 : 2 }}>
            {/* 版本号 + 日期标题行；最新版本带「最新」标记 */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                v{release.version}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {release.date}
              </Typography>
              {idx === 0 && <Chip label="最新" size="small" color="primary" sx={{ height: 20 }} />}
            </Box>
            <List dense disablePadding>
              {release.content.map((item, itemIdx) => (
                <ListItem key={itemIdx} alignItems="flex-start" sx={{ pl: 0, py: 0.25 }}>
                  <ListItemIcon sx={{ minWidth: 24, mt: 0.8 }}>
                    <FiberManualRecordIcon sx={{ fontSize: 8 }} />
                  </ListItemIcon>
                  <ListItemText
                    primary={item}
                    primaryTypographyProps={{ variant: 'body2', style: { lineHeight: 1.6 } }}
                  />
                </ListItem>
              ))}
            </List>
            {idx === updateHistory.length - 1 ? null : <Divider sx={{ mt: 2 }} />}
          </Box>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} autoFocus>关闭</Button>
      </DialogActions>
    </Dialog>
  );
}

export default ChangelogDialog;
