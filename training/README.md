# Laboratório privado de classificação

Use somente vídeos próprios autorizados e sem dados pessoais. O objetivo desta ferramenta é verificar uma classe visual por experimento. Um exemplo é a presença de tela escura. Ela não alimenta automaticamente o aplicativo. Use uma pasta datasets separada por experimento, com sessões independentes de treino e validação, e mantenha um conjunto adicional reservado para teste final.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r ai/requirements.txt
.\.venv\Scripts\python ai/dataset.py collect treino1 --video D:\privado\a.mp4 --step 500
.\.venv\Scripts\python ai/dataset.py collect teste1 --video D:\privado\b.mp4 --step 500
.\.venv\Scripts\python ai/dataset.py annotate treino1 teste1
.\.venv\Scripts\python ai/dataset.py train treino1
.\.venv\Scripts\python ai/dataset.py validate teste1
.\.venv\Scripts\python -m unittest discover -s tests
```

Em annotate, com a janela da ferramenta em foco, use 1 para classe presente, 0 para ausente e Esc para interromper. Outras teclas pulam exemplos incertos. É possível corrigir o CSV local. Os rótulos são salvos a cada escolha. O identificador deve representar uma sessão inteira. Não coloque trechos da mesma sessão em conjuntos distintos. A ferramenta recusa reutilizar o mesmo identificador na validação e exige ambas as classes.

O classificador de referência calcula dois centroides de imagens de luminância 24 × 14 e classifica por distância euclidiana. Os pesos locais ficam em datasets/baseline.npz e serão substituídos ao treinar novamente. A validação produz matriz de confusão, precisão e revocação. Não é um detector de HUD pronto para produção. Antes de integrar modelos, medir por modalidade, versão de HUD, resolução, idioma e periférico, avaliar falsos positivos por minuto e erro temporal, calibrar a confiança e documentar origem, licença e limites. Nenhuma saída deste laboratório representa desempenho de um jogador.