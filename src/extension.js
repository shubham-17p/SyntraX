// src/extension.js — SyntraX The Third Eye v3
// by Shubham Patel

const vscode = require('vscode');
const ChatViewProvider = require('./ChatViewProvider');

function activate(context) {
    const provider = new ChatViewProvider(context);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(
            'syntrax.chatView',
            provider,
            // ✅ FIX: keeps webview alive when user switches panels,
            // so chat doesn't reload on every focus switch
            { webviewOptions: { retainContextWhenHidden: true } }
        )
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('syntrax.openChat', () => {
            vscode.commands.executeCommand('syntrax.chatView.focus');
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('syntrax.setApiKey', async () => {
            const key = await vscode.window.showInputBox({
                prompt: 'Enter your Gemini API Key',
                placeHolder: 'AIzaSy...',
                password: true,
                ignoreFocusOut: true
            });
            if (key) {
                await context.secrets.store('syntrax_key', key);
                provider.postToWebview({ command: 'keySet' });
                vscode.window.showInformationMessage('✅ SyntraX: API Key saved!');
            }
        })
    );
}

function deactivate() {}
module.exports = { activate, deactivate };