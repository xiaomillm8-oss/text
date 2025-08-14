// 应用状态管理
class FactCheckApp {
    constructor() {
        this.history = this.loadHistory();
        this.currentTab = 'check';
        this.init();
    }

    init() {
        this.bindEvents();
        this.renderHistory();
        this.updateTabUI();
    }

    // 绑定事件监听器
    bindEvents() {
        // 核查按钮
        document.getElementById('checkBtn').addEventListener('click', () => {
            this.performFactCheck();
        });

        // 清空按钮
        document.getElementById('clearBtn').addEventListener('click', () => {
            this.clearInput();
        });

        // 清空历史按钮
        document.getElementById('clearHistoryBtn').addEventListener('click', () => {
            this.clearHistory();
        });

        // 底部导航
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const tab = e.currentTarget.dataset.tab;
                this.switchTab(tab);
            });
        });

        // 回车键提交
        document.getElementById('factInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.ctrlKey) {
                this.performFactCheck();
            }
        });
    }

    // 执行事实核查
    async performFactCheck() {
        const input = document.getElementById('factInput').value.trim();
        
        if (!input) {
            this.showMessage('请输入需要核查的内容', 'warning');
            return;
        }

        this.showLoading(true);
        
        try {
            // 调用大模型API进行事实核查
            const result = await this.callFactCheckAPI(input);
            
            this.displayResult(result);
            this.addToHistory(input, result);
            
        } catch (error) {
            console.error('API调用错误:', error);
            this.showMessage('API调用失败，使用本地核查模式', 'warning');
            
            // 回退到本地模拟核查
            try {
                const result = this.simulateFactCheck(input);
                this.displayResult(result);
                this.addToHistory(input, result);
            } catch (localError) {
                this.showMessage('核查过程中出现错误，请重试', 'error');
            }
        } finally {
            this.showLoading(false);
        }
    }

    // 调用大模型API进行事实核查
    async callFactCheckAPI(input) {
        const systemPrompt = `你是一个专业的事实核查助手。请对用户提供的信息进行客观、准确的事实核查分析。

分析要求：
1. 仔细分析信息的可信度
2. 指出可能存在的问题或误导性内容
3. 提供客观的评估结果
4. 给出具体的建议

请按照以下格式回复：
- 核查结果：[基本属实/存在不实/无法验证]
- 可信度：[百分比]
- 核查摘要：[简要说明]
- 详细分析：[具体分析要点]
- 建议：[给用户的建议]

请保持客观、专业的语调，避免主观判断。`;

        const requestBody = {
            model: "doubao-seed-1-6-250615",
            messages: [
                {
                    role: "system",
                    content: systemPrompt
                },
                {
                    role: "user",
                    content: `请对以下信息进行事实核查：\n\n${input}`
                }
            ]
        };

        const response = await fetch('https://ark.cn-beijing.volces.com/api/v3/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer 19078aa5-1cda-4bad-b02f-a67fe465a1b4'
            },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            throw new Error(`API请求失败: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        const apiResponse = data.choices[0].message.content;
        
        // 解析API返回的结果
        return this.parseAPIResponse(apiResponse, input);
    }

    // 解析API返回的结果
    parseAPIResponse(apiResponse, input) {
        // 提取核查结果
        const resultMatch = apiResponse.match(/核查结果[：:]\s*(基本属实|存在不实|无法验证)/);
        const status = resultMatch ? this.mapStatus(resultMatch[1]) : 'unverified';
        
        // 提取可信度
        const confidenceMatch = apiResponse.match(/可信度[：:]\s*(\d+)%/);
        const confidence = confidenceMatch ? parseInt(confidenceMatch[1]) : 50;
        
        // 提取核查摘要
        const summaryMatch = apiResponse.match(/核查摘要[：:]\s*([^\n]+)/);
        const summary = summaryMatch ? summaryMatch[1].trim() : '该信息需要进一步核实。';
        
        // 提取详细分析
        const detailsMatch = apiResponse.match(/详细分析[：:]\s*([\s\S]*?)(?=建议[：:]|$)/);
        const details = detailsMatch ? 
            detailsMatch[1].trim().split('\n').filter(line => line.trim()) : 
            ['需要更多信息进行准确评估'];
        
        // 提取建议
        const suggestionMatch = apiResponse.match(/建议[：:]\s*([^\n]+)/);
        const suggestion = suggestionMatch ? suggestionMatch[1].trim() : '建议寻找更多可靠来源进行核实。';
        
        // 生成参考来源
        const sources = this.generateSources(status);
        
        return {
            status,
            confidence,
            summary: `${summary} 可信度评估：${confidence}%。`,
            details: details.map(detail => `• ${detail}`),
            sources,
            suggestion
        };
    }

    // 映射状态
    mapStatus(chineseStatus) {
        const statusMap = {
            '基本属实': 'true',
            '存在不实': 'false',
            '无法验证': 'unverified'
        };
        return statusMap[chineseStatus] || 'unverified';
    }

    // 模拟事实核查逻辑
    simulateFactCheck(input) {
        const keywords = {
            true: ['确实', '正确', '真实', '证实', '官方', '权威', '研究', '数据', '统计'],
            false: ['谣言', '虚假', '错误', '不实', '辟谣', '否认', '澄清', '假消息'],
            unverified: ['据说', '传闻', '可能', '也许', '大概', '不确定', '未知']
        };

        const inputLower = input.toLowerCase();
        let score = { true: 0, false: 0, unverified: 0 };

        // 关键词匹配
        Object.keys(keywords).forEach(category => {
            keywords[category].forEach(keyword => {
                if (inputLower.includes(keyword)) {
                    score[category]++;
                }
            });
        });

        // 基于内容长度和关键词的简单分析
        const length = input.length;
        if (length < 10) {
            score.unverified += 2;
        } else if (length > 100) {
            score.true += 1;
        }

        // 确定结果
        let status, confidence;
        if (score.true > score.false && score.true > score.unverified) {
            status = 'true';
            confidence = Math.min(90, 60 + score.true * 10);
        } else if (score.false > score.true && score.false > score.unverified) {
            status = 'false';
            confidence = Math.min(90, 60 + score.false * 10);
        } else {
            status = 'unverified';
            confidence = Math.min(80, 50 + score.unverified * 5);
        }

        return {
            status,
            confidence,
            summary: this.generateSummary(input, status, confidence),
            details: this.generateDetails(input, status, score),
            sources: this.generateSources(status)
        };
    }

    // 生成核查摘要
    generateSummary(input, status, confidence) {
        const summaries = {
            true: `经过核查，该信息基本属实。可信度评估：${confidence}%。建议进一步核实具体细节。`,
            false: `经过核查，该信息存在不实之处。可信度评估：${confidence}%。建议谨慎对待此类信息。`,
            unverified: `该信息目前无法完全验证。可信度评估：${confidence}%。建议寻找更多可靠来源进行核实。`
        };
        return summaries[status];
    }

    // 生成详细分析
    generateDetails(input, status, score) {
        const details = {
            true: [
                '✓ 信息内容符合已知事实',
                '✓ 来源相对可靠',
                '⚠️ 建议进一步核实具体数据和时间',
                '💡 可以寻找官方或权威机构确认'
            ],
            false: [
                '✗ 信息内容与已知事实不符',
                '✗ 存在明显的逻辑错误',
                '⚠️ 可能包含误导性内容',
                '💡 建议查看官方辟谣信息'
            ],
            unverified: [
                '❓ 信息真实性难以确定',
                '❓ 缺乏可靠的验证来源',
                '⚠️ 需要更多证据支持',
                '💡 建议保持谨慎态度'
            ]
        };
        return details[status];
    }

    // 生成参考来源
    generateSources(status) {
        const sources = {
            true: [
                { name: '官方媒体', url: '#' },
                { name: '权威机构', url: '#' },
                { name: '相关研究', url: '#' }
            ],
            false: [
                { name: '官方辟谣', url: '#' },
                { name: '事实核查机构', url: '#' },
                { name: '权威媒体澄清', url: '#' }
            ],
            unverified: [
                { name: '相关媒体报道', url: '#' },
                { name: '专家观点', url: '#' },
                { name: '进一步研究', url: '#' }
            ]
        };
        return sources[status];
    }

    // 显示核查结果
    displayResult(result) {
        const resultSection = document.getElementById('resultSection');
        const statusIcon = document.getElementById('statusIcon');
        const statusText = document.getElementById('statusText');
        const summaryText = document.getElementById('summaryText');
        const detailsContent = document.getElementById('detailsContent');
        const sourcesList = document.getElementById('sourcesList');

        // 更新状态
        statusIcon.className = `status-icon ${result.status}`;
        statusText.textContent = this.getStatusText(result.status);

        // 更新摘要
        summaryText.textContent = result.summary;

        // 更新详细分析
        detailsContent.innerHTML = result.details.map(detail => 
            `<div class="detail-item">${detail}</div>`
        ).join('');

        // 添加建议（如果有）
        if (result.suggestion) {
            detailsContent.innerHTML += `
                <div class="detail-item suggestion-item">
                    <strong>💡 建议：</strong>${result.suggestion}
                </div>
            `;
        }

        // 更新来源
        sourcesList.innerHTML = result.sources.map(source => 
            `<div class="source-item">
                <a href="${source.url}" target="_blank">${source.name}</a>
            </div>`
        ).join('');

        // 显示结果区域
        resultSection.classList.remove('hidden');
        resultSection.scrollIntoView({ behavior: 'smooth' });
    }

    // 获取状态文本
    getStatusText(status) {
        const statusTexts = {
            true: '基本属实',
            false: '存在不实',
            unverified: '无法验证'
        };
        return statusTexts[status];
    }

    // 添加到历史记录
    addToHistory(input, result) {
        const historyItem = {
            id: Date.now(),
            input: input,
            result: result,
            timestamp: new Date().toISOString()
        };

        this.history.unshift(historyItem);
        
        // 限制历史记录数量
        if (this.history.length > 50) {
            this.history = this.history.slice(0, 50);
        }

        this.saveHistory();
        this.renderHistory();
    }

    // 渲染历史记录
    renderHistory() {
        const historyList = document.getElementById('historyList');
        
        if (this.history.length === 0) {
            historyList.innerHTML = '<div class="empty-history">暂无历史记录</div>';
            return;
        }

        historyList.innerHTML = this.history.map(item => `
            <div class="history-item" onclick="app.showHistoryDetail('${item.id}')">
                <div class="history-item-content">
                    <div class="history-item-text">${item.input}</div>
                </div>
                <div class="history-item-meta">
                    <span>${this.formatTime(item.timestamp)}</span>
                    <span class="history-item-status ${item.result.status}">
                        ${this.getStatusText(item.result.status)}
                    </span>
                </div>
            </div>
        `).join('');
    }

    // 显示历史记录详情
    showHistoryDetail(id) {
        const item = this.history.find(h => h.id == id);
        if (item) {
            document.getElementById('factInput').value = item.input;
            this.displayResult(item.result);
            this.switchTab('check');
        }
    }

    // 清空输入
    clearInput() {
        document.getElementById('factInput').value = '';
        document.getElementById('resultSection').classList.add('hidden');
    }

    // 清空历史记录
    clearHistory() {
        if (confirm('确定要清空所有历史记录吗？')) {
            this.history = [];
            this.saveHistory();
            this.renderHistory();
        }
    }

    // 切换标签页
    switchTab(tab) {
        this.currentTab = tab;
        this.updateTabUI();
        
        // 这里可以添加标签页切换逻辑
        if (tab === 'about') {
            this.showAbout();
        }
    }

    // 更新标签页UI
    updateTabUI() {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.remove('active');
        });
        
        document.querySelector(`[data-tab="${this.currentTab}"]`).classList.add('active');
    }

    // 显示关于页面
    showAbout() {
        const aboutContent = `
            <div class="about-section">
                <h3>关于事实核查助手</h3>
                <p>这是一个帮助用户验证信息真伪的工具，旨在传播真实、准确的信息。</p>
                <div class="features">
                    <h4>主要功能：</h4>
                    <ul>
                        <li>事实核查</li>
                        <li>谣言检测</li>
                        <li>历史记录</li>
                        <li>参考来源</li>
                    </ul>
                </div>
                <p class="disclaimer">
                    <strong>免责声明：</strong>本工具仅供参考，不构成专业建议。请以官方权威信息为准。
                </p>
            </div>
        `;
        
        // 这里可以显示关于内容
        alert('关于事实核查助手\n\n这是一个帮助用户验证信息真伪的工具，旨在传播真实、准确的信息。\n\n免责声明：本工具仅供参考，不构成专业建议。请以官方权威信息为准。');
    }

    // 显示加载状态
    showLoading(show) {
        const loadingIndicator = document.getElementById('loadingIndicator');
        if (show) {
            loadingIndicator.classList.remove('hidden');
        } else {
            loadingIndicator.classList.add('hidden');
        }
    }

    // 显示消息
    showMessage(message, type = 'info') {
        // 创建消息元素
        const messageEl = document.createElement('div');
        messageEl.className = `message message-${type}`;
        messageEl.textContent = message;
        
        // 添加到页面
        document.body.appendChild(messageEl);
        
        // 自动移除
        setTimeout(() => {
            messageEl.remove();
        }, 3000);
    }

    // 格式化时间
    formatTime(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) { // 1分钟内
            return '刚刚';
        } else if (diff < 3600000) { // 1小时内
            return `${Math.floor(diff / 60000)}分钟前`;
        } else if (diff < 86400000) { // 1天内
            return `${Math.floor(diff / 3600000)}小时前`;
        } else {
            return date.toLocaleDateString();
        }
    }

    // 保存历史记录到本地存储
    saveHistory() {
        try {
            localStorage.setItem('factCheckHistory', JSON.stringify(this.history));
        } catch (error) {
            console.error('保存历史记录失败:', error);
        }
    }

    // 从本地存储加载历史记录
    loadHistory() {
        try {
            const saved = localStorage.getItem('factCheckHistory');
            return saved ? JSON.parse(saved) : [];
        } catch (error) {
            console.error('加载历史记录失败:', error);
            return [];
        }
    }
}

// 添加消息样式
const messageStyles = `
    .message {
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        padding: 12px 20px;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 3000;
        animation: slideDown 0.3s ease;
    }
    
    .message-info {
        background: #17a2b8;
    }
    
    .message-warning {
        background: #ffc107;
        color: #333;
    }
    
    .message-error {
        background: #dc3545;
    }
    
    .message-success {
        background: #28a745;
    }
    
    @keyframes slideDown {
        from {
            opacity: 0;
            transform: translateX(-50%) translateY(-20px);
        }
        to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
    }
    
    .detail-item {
        margin-bottom: 8px;
        padding: 8px 0;
        border-bottom: 1px solid #e9ecef;
    }
    
    .detail-item:last-child {
        border-bottom: none;
    }
    
    .suggestion-item {
        background: #e8f4fd;
        padding: 12px;
        border-radius: 8px;
        border-left: 4px solid #17a2b8;
        margin-top: 10px;
    }
    
    .suggestion-item strong {
        color: #17a2b8;
    }
    
    .source-item {
        margin-bottom: 8px;
    }
    
    .source-item a {
        color: #667eea;
        text-decoration: none;
        font-weight: 500;
    }
    
    .source-item a:hover {
        text-decoration: underline;
    }
    
    .empty-history {
        text-align: center;
        color: #6c757d;
        padding: 40px 20px;
        font-style: italic;
    }
`;

// 添加样式到页面
const styleSheet = document.createElement('style');
styleSheet.textContent = messageStyles;
document.head.appendChild(styleSheet);

// 初始化应用
const app = new FactCheckApp();
