// Configuração do PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// Elementos do DOM
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const loadingIndicator = document.getElementById('loadingIndicator');
const resultsContainer = document.getElementById('resultsContainer');
const resetBtn = document.getElementById('resetBtn');

// Dicionário de palavras-chave suspeitas (indicadores de desinformação)
const suspiciousKeywords = {
    high: ['fake', 'falso', 'mentira', 'conspiração', 'boato', 'rumor', 'não verificado', 'alegadamente', 'supostamente', 'sem fonte'],
    medium: ['pode ser', 'talvez', 'possivelmente', 'segundo relatos', 'alguns dizem', 'acredita-se que'],
    credible: ['estudo', 'pesquisa', 'comprovado', 'verificado', 'confirmado', 'cientificamente', 'dados', 'evidência', 'fonte oficial']
};

// Padrões de URLs confiáveis
const credibleDomains = [
    'gov.br', 'edu.br', 'org.br', 'fiocruz.br', 'cnpq.br', 'capes.gov.br',
    'who.int', 'nasa.gov', 'bbc.com', 'reuters.com', 'apnews.com',
    'scielo.org', 'scholar.google.com', 'pubmed.ncbi.nlm.nih.gov'
];

// Event Listeners para Upload
uploadArea.addEventListener('click', () => fileInput.click());

uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFile(e.target.files[0]);
    }
});

resetBtn.addEventListener('click', resetForm);

// Função principal para processar arquivo
async function handleFile(file) {
    const validTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
    
    if (!validTypes.includes(file.type)) {
        alert('Por favor, selecione um arquivo PDF ou Imagem (PNG, JPG).');
        return;
    }

    if (file.size > 10 * 1024 * 1024) { // 10MB
        alert('O arquivo é muito grande. Máximo 10MB.');
        return;
    }

    showLoading();
    
    try {
        let extractedText = '';

        if (file.type === 'application/pdf') {
            extractedText = await extractTextFromPDF(file);
        } else {
            extractedText = await extractTextFromImage(file);
        }

        const analysis = analyzeText(extractedText);
        displayResults(file.name, extractedText, analysis);
    } catch (error) {
        console.error('Erro ao processar arquivo:', error);
        alert('Erro ao processar o arquivo. Tente novamente.');
        hideLoading();
    }
}

// Extrair texto de PDF
async function extractTextFromPDF(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = async (e) => {
            try {
                const pdf = await pdfjsLib.getDocument({ data: e.target.result }).promise;
                let fullText = '';

                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    const pageText = textContent.items.map(item => item.str).join(' ');
                    fullText += pageText + '\n';
                }

                resolve(fullText);
            } catch (error) {
                reject(error);
            }
        };

        reader.onerror = () => reject(new Error('Erro ao ler o arquivo'));
        reader.readAsArrayBuffer(file);
    });
}

// Extrair texto de Imagem usando OCR
async function extractTextFromImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = async (e) => {
            try {
                const { data: { text } } = await Tesseract.recognize(
                    e.target.result,
                    'por',
                    {
                        logger: m => console.log('OCR Progress:', m)
                    }
                );
                resolve(text);
            } catch (error) {
                reject(error);
            }
        };

        reader.onerror = () => reject(new Error('Erro ao ler a imagem'));
        reader.readAsDataURL(file);
    });
}

// Analisar texto para confiabilidade
function analyzeText(text) {
    const lowerText = text.toLowerCase();
    const words = lowerText.split(/\s+/);
    
    let suspiciousCount = 0;
    let credibleCount = 0;
    let urlCount = 0;
    let sourceCount = 0;

    // Contar palavras suspeitas e confiáveis
    words.forEach(word => {
        suspiciousKeywords.high.forEach(keyword => {
            if (word.includes(keyword)) suspiciousCount += 2;
        });
        suspiciousKeywords.medium.forEach(keyword => {
            if (word.includes(keyword)) suspiciousCount += 1;
        });
        suspiciousKeywords.credible.forEach(keyword => {
            if (word.includes(keyword)) credibleCount += 2;
        });
    });

    // Contar URLs
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const urls = text.match(urlRegex) || [];
    urlCount = urls.length;

    // Verificar se há URLs de domínios confiáveis
    urls.forEach(url => {
        credibleDomains.forEach(domain => {
            if (url.includes(domain)) sourceCount++;
        });
    });

    // Verificar citações e referências
    const citationPatterns = [
        /segundo\s+(?:o|a|os|as)\s+\w+/gi,
        /de\s+acordo\s+com/gi,
        /fonte:\s+\w+/gi,
        /referência:\s+\w+/gi,
        /\[\d+\]/g
    ];

    let citationCount = 0;
    citationPatterns.forEach(pattern => {
        const matches = text.match(pattern);
        if (matches) citationCount += matches.length;
    });

    // Calcular score de confiabilidade (0-100)
    let confidenceScore = 50; // Base neutra

    // Adicionar pontos por indicadores positivos
    confidenceScore += Math.min(credibleCount * 2, 20); // Máximo +20
    confidenceScore += Math.min(urlCount * 3, 15); // Máximo +15
    confidenceScore += Math.min(sourceCount * 5, 15); // Máximo +15
    confidenceScore += Math.min(citationCount * 1, 10); // Máximo +10

    // Subtrair pontos por indicadores negativos
    confidenceScore -= Math.min(suspiciousCount * 3, 30); // Máximo -30

    // Garantir que o score fique entre 0 e 100
    confidenceScore = Math.max(0, Math.min(100, confidenceScore));

    // Determinar nível de confiabilidade
    let confidenceLevel = 'baixa';
    if (confidenceScore >= 70) confidenceLevel = 'alta';
    else if (confidenceScore >= 50) confidenceLevel = 'média';

    return {
        score: Math.round(confidenceScore),
        level: confidenceLevel,
        suspiciousCount,
        credibleCount,
        urlCount,
        sourceCount,
        citationCount,
        wordCount: words.length,
        textLength: text.length
    };
}

// Exibir resultados
function displayResults(fileName, extractedText, analysis) {
    hideLoading();

    document.getElementById('fileName').textContent = `Arquivo: ${fileName}`;
    
    const scoreElement = document.getElementById('confidenceScore');
    scoreElement.textContent = `Confiabilidade: ${analysis.score}%`;
    scoreElement.className = `confidence-score ${analysis.level === 'alta' ? 'high' : analysis.level === 'média' ? 'medium' : 'low'}`;

    // Exibir texto extraído (primeiros 500 caracteres)
    const displayText = extractedText.substring(0, 500) + (extractedText.length > 500 ? '...' : '');
    document.getElementById('extractedText').textContent = displayText || 'Nenhum texto foi extraído.';

    // Gerar análise
    const analysisList = document.getElementById('analysisList');
    analysisList.innerHTML = '';

    const analysisItems = [
        { label: 'Palavras-chave confiáveis encontradas', value: analysis.credibleCount },
        { label: 'Palavras-chave suspeitas encontradas', value: analysis.suspiciousCount },
        { label: 'URLs encontradas', value: analysis.urlCount },
        { label: 'URLs de domínios confiáveis', value: analysis.sourceCount },
        { label: 'Citações e referências', value: analysis.citationCount },
        { label: 'Total de palavras', value: analysis.wordCount }
    ];

    analysisItems.forEach(item => {
        const li = document.createElement('li');
        li.textContent = `${item.label}: ${item.value}`;
        analysisList.appendChild(li);
    });

    // Gerar recomendações
    const recommendationsList = document.getElementById('recommendationsList');
    recommendationsList.innerHTML = '';

    const recommendations = generateRecommendations(analysis, extractedText);
    recommendations.forEach(rec => {
        const li = document.createElement('li');
        li.textContent = rec;
        recommendationsList.appendChild(li);
    });

    resultsContainer.style.display = 'block';
}

// Gerar recomendações baseadas na análise
function generateRecommendations(analysis, text) {
    const recommendations = [];

    if (analysis.score >= 70) {
        recommendations.push('✓ Este documento apresenta indicadores de alta confiabilidade.');
        recommendations.push('✓ Contém múltiplas fontes confiáveis e citações apropriadas.');
    } else if (analysis.score >= 50) {
        recommendations.push('⚠ Este documento apresenta confiabilidade média.');
        recommendations.push('⚠ Recomenda-se verificar as fontes citadas independentemente.');
    } else {
        recommendations.push('✗ Este documento apresenta indicadores de baixa confiabilidade.');
        recommendations.push('✗ Procure por fontes alternativas antes de compartilhar.');
    }

    if (analysis.urlCount === 0) {
        recommendations.push('⚠ Nenhuma URL foi encontrada. Verifique se há referências às fontes.');
    } else if (analysis.sourceCount === 0) {
        recommendations.push('⚠ As URLs encontradas não são de domínios conhecidos como confiáveis.');
    } else {
        recommendations.push('✓ Contém referências de fontes confiáveis.');
    }

    if (analysis.citationCount === 0) {
        recommendations.push('⚠ Nenhuma citação ou referência foi encontrada.');
    } else {
        recommendations.push('✓ O documento contém citações e referências.');
    }

    if (analysis.suspiciousCount > 0) {
        recommendations.push(`⚠ Foram encontradas ${analysis.suspiciousCount} palavras-chave suspeitas. Analise com cuidado.`);
    }

    recommendations.push('💡 Sempre verifique informações importantes em múltiplas fontes confiáveis.');
    recommendations.push('💡 Consulte agências de fact-checking como Aos Fatos ou Agência Lupa.');

    return recommendations;
}

// Mostrar indicador de carregamento
function showLoading() {
    loadingIndicator.style.display = 'block';
    resultsContainer.style.display = 'none';
}

// Ocultar indicador de carregamento
function hideLoading() {
    loadingIndicator.style.display = 'none';
}

// Resetar formulário
function resetForm() {
    fileInput.value = '';
    resultsContainer.style.display = 'none';
    loadingIndicator.style.display = 'none';
    uploadArea.classList.remove('dragover');
}