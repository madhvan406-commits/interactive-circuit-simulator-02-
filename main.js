// ===== GET ELEMENTS =====
const studyInput = document.getElementById("studyHours");
const syllabusInput = document.getElementById("syllabus");
const phoneInput = document.getElementById("phone");
const focusInput = document.getElementById("focus");
const revealBtn = document.getElementById("revealBtn");
const resultCard = document.getElementById("resultCard");
const scoreFill = document.getElementById("progressFill");
const feedbackEl = document.getElementById("feedback");
const historyList = document.getElementById("historyList");
const streakCountEl = document.getElementById("streakCount");
const dailyReminderEl = document.getElementById("dailyReminder");

// ===== LOAD HISTORY =====
let history = JSON.parse(localStorage.getItem("examHistory")) || [];
displayHistory();

// ===== STREAK LOGIC =====
let streak = JSON.parse(localStorage.getItem("streak")) || 0;
let lastDate = localStorage.getItem("lastDate") || null;

function updateStreakOnLoad() {
  const today = new Date().toLocaleDateString();

  if(lastDate === today){
    dailyReminderEl.textContent = "You already recorded your truth today. Stay disciplined!";
  } else {
    dailyReminderEl.textContent = "⚠️ Enter your data today! Don’t cheat yourself!";
  }

  streakCountEl.textContent = streak;
}

// Call on load
updateStreakOnLoad();

// ===== REVEAL TRUTH =====
revealBtn.addEventListener("click", () => {
  const study = parseFloat(studyInput.value) || 0;
  const syllabus = parseFloat(syllabusInput.value) || 0;
  const phone = parseFloat(phoneInput.value) || 0;
  const focus = parseFloat(focusInput.value) || 1;

  // ---- BRUTAL LOGIC ----
  let score = Math.round((study * 5) + (syllabus * 0.5) + (focus * 5) - (phone * 3));
  if(score > 100) score = 100;
  if(score < 0) score = 0;

  // ---- FEEDBACK ----
  let feedback = "";
  if(score >= 80){
    feedback = "You’re disciplined. Don’t relax!";
  } else if(score >= 50){
    feedback = "Average. Stop lying to yourself!";
  } else {
    feedback = "You’re wasting potential. Brutal reality!";
  }

  // ---- SHOW RESULT ----
  resultCard.style.display = "block";
  animateProgress(score);
  feedbackEl.textContent = feedback;
  speakFeedback(feedback);

  // ---- SAVE HISTORY ----
  const today = new Date().toLocaleDateString();
  history.push({ date: today, score: score });
  if(history.length > 7) history.shift();
  localStorage.setItem("examHistory", JSON.stringify(history));
  displayHistory();

  // ---- UPDATE STREAK ----
  if(lastDate !== today){
    if(lastDate){
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yDate = yesterday.toLocaleDateString();
      if(lastDate === yDate){
        streak++; // continue streak
      } else {
        streak = 1; // reset streak
      }
    } else {
      streak = 1; // first day
    }
    lastDate = today;
    localStorage.setItem("streak", JSON.stringify(streak));
    localStorage.setItem("lastDate", lastDate);
    streakCountEl.textContent = streak;
    dailyReminderEl.textContent = "🔥 Truth recorded! Keep the streak alive!";
  }
  
  // ---- UPDATE CHART ----
  updateChart();
});

// ===== ANIMATE PROGRESS BAR =====
function animateProgress(score){
  scoreFill.style.width = "0%";
  let width = 0;
  const interval = setInterval(() => {
    if(width >= score){
      clearInterval(interval);
    } else {
      width++;
      scoreFill.style.width = width + "%";
      scoreFill.textContent = width + "%";
    }
  }, 15); // speed of animation
}

// ===== DISPLAY HISTORY =====
function displayHistory(){
  historyList.innerHTML = "";
  history.forEach(day => {
    historyList.innerHTML += `<li>${day.date} → ${day.score}/100</li>`;
  });
}

// ===== VOICE FEEDBACK =====
function speakFeedback(text){
  if('speechSynthesis' in window){
    const msg = new SpeechSynthesisUtterance();
    msg.text = text;
    msg.rate = 0.9;
    msg.pitch = 1;
    msg.volume = 1;
    window.speechSynthesis.speak(msg);
  }
}

// ===== CHART.JS ANALYTICS =====
let scoreChart;

function updateChart(){
  const labels = history.map(h => h.date);
  const data = history.map(h => h.score);

  const chartData = {
    labels: labels,
    datasets: [{
      label: 'Exam Readiness Score',
      data: data,
      fill: true,
      backgroundColor: 'rgba(255,63,63,0.2)',
      borderColor: 'rgba(255,63,63,1)',
      tension: 0.3,
      pointBackgroundColor: 'red'
    }]
  };

  const config = {
    type: 'line',
    data: chartData,
    options: {
      responsive: true,
      scales: {
        y: {
          min: 0,
          max: 100
        }
      }
    }
  };

  if(scoreChart) scoreChart.destroy();
  const ctx = document.getElementById('scoreChart').getContext('2d');
  scoreChart = new Chart(ctx, config);
}

// Call chart on load
updateChart();