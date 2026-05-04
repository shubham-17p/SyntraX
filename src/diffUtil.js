// src/diffUtil.js — SyntraX The Third Eye v3
// by Shubham Patel

const vscode = require('vscode');
const fs     = require('fs');
const path   = require('path');
const os     = require('os');

async function showDiff(originalPath, newContent) {
    const ext     = path.extname(originalPath);
    const fname   = path.basename(originalPath, ext);
    const tmpFile = path.join(os.tmpdir(), `syntrax_${fname}_${Date.now()}${ext}`);

    // Write fixed content to temp file
    fs.writeFileSync(tmpFile, newContent, 'utf-8');

    await vscode.commands.executeCommand(
        'vscode.diff',
        vscode.Uri.file(originalPath),
        vscode.Uri.file(tmpFile),
        `SyntraX: ${path.basename(originalPath)} — Before vs After`
    );

    // Auto cleanup after 1 hour
    setTimeout(() => { try { fs.unlinkSync(tmpFile); } catch(e) {} }, 3600000);
}

module.exports = { showDiff };
