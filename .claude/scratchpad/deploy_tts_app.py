# -*- coding: utf-8 -*-
# tts-app 部署脚本：将 dist 产物上传到 192.168.23.176
# js/css -> /home1/wangqi/workspace/web/build/assets/
# tts-editor.html -> /home1/wangqi/workspace/web/templates/
# 密码从环境变量 DEPLOY_PASSWORD 读取，避免硬编码落盘
import glob
import os
import sys
import paramiko

HOST = "192.168.23.176"
USER = "root"
PASSWORD = os.environ.get("DEPLOY_PASSWORD")
if not PASSWORD:
    sys.exit("请先设置环境变量 DEPLOY_PASSWORD")
DIST = r"C:\Users\DT-Gengrunc\workspace-vite\tts-app\dist"

# 收集待上传文件：(本地路径, 远程路径)
uploads = []
for f in glob.glob(os.path.join(DIST, "assets", "*")):
    uploads.append((f, "/home1/wangqi/workspace/web/build/assets/" + os.path.basename(f)))
uploads.append((os.path.join(DIST, "tts-editor.html"),
                "/home1/wangqi/workspace/web/templates/tts-editor.html"))

ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect(HOST, username=USER, password=PASSWORD, timeout=15)
sftp = ssh.open_sftp()
for local, remote in uploads:
    sftp.put(local, remote)
    print(f"OK {os.path.basename(local)} -> {remote}")
sftp.close()
ssh.close()
print("部署完成")
