// index.js
// SyntraX — The Third Eye
// Created by Shubham Patel

const fs   = require('fs');
const path = require('path');
const { Type } = require('@google/genai');

// ── LIST FILES ───────────────────────────────

const listFilesTool = {
    name: 'list_files',
    description: 'Get all code files in a directory recursively',
    parameters: {
        type: Type.OBJECT,
        properties: {
            directory: { type: Type.STRING, description: 'Directory path to scan' }
        },
        required: ['directory']
    },
    execute({ directory }) {
        const files = [];
        const exts  = ['.js','.jsx','.ts','.tsx','.html','.css','.py','.java','.cpp','.c','.json'];
        function scan(dir) {
            try {
                for (const item of fs.readdirSync(dir)) {
                    const full = path.join(dir, item);
                    if (['node_modules','dist','build','.git'].some(x => full.includes(x))) continue;
                    const stat = fs.statSync(full);
                    if (stat.isDirectory()) scan(full);
                    else if (exts.includes(path.extname(item))) files.push(full);
                }
            } catch(e) {}
        }
        scan(directory);
        return { files };
    }
};

// ── READ FILE ────────────────────────────────

const readFileTool = {
    name: 'read_file',
    description: 'Read a file content',
    parameters: {
        type: Type.OBJECT,
        properties: {
            file_path: { type: Type.STRING, description: 'Path to file' }
        },
        required: ['file_path']
    },
    execute({ file_path }) {
        try {
            return { content: fs.readFileSync(file_path, 'utf-8') };
        } catch(e) {
            return { error: e.message };
        }
    }
};

// ── WRITE FILE ───────────────────────────────

const writeFileTool = {
    name: 'write_file',
    description: 'Write fixed content to a file',
    parameters: {
        type: Type.OBJECT,
        properties: {
            file_path: { type: Type.STRING, description: 'Path to file' },
            content:   { type: Type.STRING, description: 'Complete fixed content' }
        },
        required: ['file_path', 'content']
    },
    execute({ file_path, content }) {
        try {
            fs.mkdirSync(path.dirname(file_path), { recursive: true });
            fs.writeFileSync(file_path, content, 'utf-8');
            return { success: true };
        } catch(e) {
            return { error: e.message };
        }
    }
};

// ── CREATE FOLDER ────────────────────────────

const createFolderTool = {
    name: 'create_folder',
    description: 'Create a new folder/directory',
    parameters: {
        type: Type.OBJECT,
        properties: {
            folder_path: { type: Type.STRING, description: 'Full path of folder to create' }
        },
        required: ['folder_path']
    },
    execute({ folder_path }) {
        try {
            fs.mkdirSync(folder_path, { recursive: true });
            return { success: true, path: folder_path };
        } catch(e) {
            return { error: e.message };
        }
    }
};

// ── CREATE FILE ──────────────────────────────

const createFileTool = {
    name: 'create_file',
    description: 'Create a new file with complete content',
    parameters: {
        type: Type.OBJECT,
        properties: {
            file_path: { type: Type.STRING, description: 'Full path of file to create' },
            content:   { type: Type.STRING, description: 'Complete file content' }
        },
        required: ['file_path', 'content']
    },
    execute({ file_path, content }) {
        try {
            fs.mkdirSync(path.dirname(file_path), { recursive: true });
            fs.writeFileSync(file_path, content, 'utf-8');
            return { success: true, path: file_path };
        } catch(e) {
            return { error: e.message };
        }
    }
};

// ── DELETE FILE ──────────────────────────────

const deleteFileTool = {
    name: 'delete_file',
    description: 'Delete a file',
    parameters: {
        type: Type.OBJECT,
        properties: {
            file_path: { type: Type.STRING, description: 'Path to file to delete' }
        },
        required: ['file_path']
    },
    execute({ file_path }) {
        try {
            fs.unlinkSync(file_path);
            return { success: true };
        } catch(e) {
            return { error: e.message };
        }
    }
};

module.exports = {
    listFilesTool,
    readFileTool,
    writeFileTool,
    createFolderTool,
    createFileTool,
    deleteFileTool,
    reviewTools:   [listFilesTool, readFileTool, writeFileTool],
    generateTools: [createFolderTool, createFileTool]
};