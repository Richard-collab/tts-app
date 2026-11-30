// src/components/ParamDiffDialog.jsx
// 上传前提示弹窗（通用）：用于「源话术合成参数差异」与「音色一致性」两类提醒，
// 列出差异明细，由用户确认后继续上传或取消。标题/提示语/列名可通过 props 定制。
import {
  Button, Dialog, DialogTitle, DialogContent, DialogActions,
  Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow
} from '@mui/material';

/**
 * @param {boolean} open 是否显示
 * @param {Array<{corpusName: string, diffs: Array<{label: string, sourceValue: string, currentValue: string}>}>} diffs 差异明细
 * @param {Function} onConfirm 用户点击确认按钮
 * @param {Function} onCancel 用户点击取消
 * @param {string} title 弹窗标题
 * @param {string} message 提示语
 * @param {string} sourceLabel 「基准值」列名（如 源话术合成参数 / 上传日志中的音色）
 * @param {string} currentLabel 「本次值」列名
 */
function ParamDiffDialog({
  open, diffs, onConfirm, onCancel,
  title = '合成参数差异提示',
  message = '检测到以下语料和源话术的合成参数存在差异，请注意甄别，无误后再上传。',
  sourceLabel = '源话术合成参数',
  currentLabel = '本次合成参数'
}) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="md" fullWidth>
      <DialogTitle sx={{ color: 'warning.main' }}>{title}</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          {message}
        </Typography>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>语料名称</TableCell>
                <TableCell>参数</TableCell>
                <TableCell>{sourceLabel}</TableCell>
                <TableCell>{currentLabel}</TableCell>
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
