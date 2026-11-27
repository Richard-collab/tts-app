// src/components/ParamDiffDialog.jsx
// 上传前「源话术合成参数差异」提示弹窗：
// 列出与源话术合成参数不一致的语料明细，由用户确认后继续上传或取消。
import {
  Button, Dialog, DialogTitle, DialogContent, DialogActions,
  Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow
} from '@mui/material';

/**
 * @param {boolean} open 是否显示
 * @param {Array<{corpusName: string, diffs: Array<{label: string, sourceValue: string, currentValue: string}>}>} diffs 差异明细
 * @param {Function} onConfirm 用户点击「无误，继续上传」
 * @param {Function} onCancel 用户点击「取消」
 */
function ParamDiffDialog({ open, diffs, onConfirm, onCancel }) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="md" fullWidth>
      <DialogTitle sx={{ color: 'warning.main' }}>合成参数差异提示</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          检测到以下语料和源话术的合成参数存在差异，请注意甄别，无误后再上传。
        </Typography>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>语料名称</TableCell>
                <TableCell>参数</TableCell>
                <TableCell>源话术合成参数</TableCell>
                <TableCell>本次合成参数</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(diffs || []).map((item) =>
                item.diffs.map((diff, diffIdx) => (
                  <TableRow key={`${item.corpusName}-${diff.label}`}>
                    {/* 同一语料名称只在首行展示，便于阅读 */}
                    <TableCell>{diffIdx === 0 ? item.corpusName : ''}</TableCell>
                    <TableCell>{diff.label}</TableCell>
                    <TableCell>{diff.sourceValue}</TableCell>
                    <TableCell sx={{ color: 'warning.main', fontWeight: 'bold' }}>{diff.currentValue}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>取消</Button>
        <Button onClick={onConfirm} variant="contained" color="warning" autoFocus>无误，继续上传</Button>
      </DialogActions>
    </Dialog>
  );
}

export default ParamDiffDialog;
