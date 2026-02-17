// Chatbot Functionality
document.addEventListener('DOMContentLoaded', function() {
    const chatbotToggle = document.getElementById('chatbot-toggle');
    const chatbotWindow = document.getElementById('chatbot-window');
    const chatbotClose = document.getElementById('chatbot-close');
    const chatbotInput = document.getElementById('chatbot-input');
    const chatbotSend = document.getElementById('chatbot-send');
    const chatbotMessages = document.getElementById('chatbot-messages');

    // Toggle chatbot window
    if (chatbotToggle) {
        chatbotToggle.addEventListener('click', function() {
            chatbotWindow.classList.toggle('d-none');
            if (!chatbotWindow.classList.contains('d-none')) {
                chatbotInput.focus();
            }
        });
    }

    // Close chatbot window
    if (chatbotClose) {
        chatbotClose.addEventListener('click', function() {
            chatbotWindow.classList.add('d-none');
        });
    }

    // Send message function
    const sendMessage = async function() {
        const message = chatbotInput.value.trim();
        if (!message) return;

        // Add user message to chat
        const userMessageDiv = document.createElement('div');
        userMessageDiv.className = 'mb-2 text-end';
        userMessageDiv.innerHTML = `<span class="badge bg-primary p-2 text-wrap">${escapeHtml(message)}</span>`;
        chatbotMessages.appendChild(userMessageDiv);
        
        chatbotInput.value = '';
        chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

        // Show loading indicator
        const loadingDiv = document.createElement('div');
        loadingDiv.className = 'mb-2 text-start';
        loadingDiv.innerHTML = `<span class="badge bg-secondary p-2">جاري التفكير...</span>`;
        chatbotMessages.appendChild(loadingDiv);
        chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message })
            });

            if (!response.ok) {
                throw new Error('Network response was not ok');
            }

            const data = await response.json();
            
            // Remove loading indicator
            loadingDiv.remove();

            // Add bot response with Markdown support
            const botMessageDiv = document.createElement('div');
            botMessageDiv.className = 'mb-2 text-start';
            // استخدام marked لتحويل Markdown إلى HTML
            const formattedResponse = marked.parse(data.response);
            botMessageDiv.innerHTML = `<div class="bot-response-content bg-light p-2 rounded border shadow-sm" style="font-size: 0.9rem; text-align: right; direction: rtl;">${formattedResponse}</div>`;
            chatbotMessages.appendChild(botMessageDiv);
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
        } catch (error) {
            console.error('Error:', error);
            loadingDiv.remove();
            
            const errorDiv = document.createElement('div');
            errorDiv.className = 'mb-2 text-start';
            errorDiv.innerHTML = `<span class="badge bg-danger p-2">عذراً، حدث خطأ في الاتصال. يرجى المحاولة لاحقاً.</span>`;
            chatbotMessages.appendChild(errorDiv);
            chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
        }
    };

    // Send button click event
    if (chatbotSend) {
        chatbotSend.addEventListener('click', sendMessage);
    }

    // Enter key to send message
    if (chatbotInput) {
        chatbotInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
    }

    // Escape key to close chatbot
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && !chatbotWindow.classList.contains('d-none')) {
            chatbotWindow.classList.add('d-none');
        }
    });
});

// Helper function to escape HTML
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}
