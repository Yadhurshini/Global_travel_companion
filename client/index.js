// ===== CONFIG =====
const BACKEND_URL = 'http://localhost:5000';
const API_BASE = 'http://localhost:5000'; // your backend API

// ===== DOM ELEMENTS =====
const loginBtn = document.getElementById('login-btn');
const googleLoginBtn = document.getElementById('google-login-btn');
const logoutBtn = document.getElementById('logout-btn');
const userInfo = document.getElementById('user-info');
const userName = document.getElementById('user-name');
const loginPrompt = document.getElementById('login-prompt');
const loginRequired = document.getElementById('login-required');
const travelData = document.getElementById('travel-data');
const countrySearch = document.getElementById('country-search');
const searchBtn = document.getElementById('search-btn');
const historyList = document.getElementById('history-list');

// Country data elements
const countryNameEl = document.getElementById('country-name');
const safetyBadgeEl = document.getElementById('safety-badge');
const countryCapitalEl = document.getElementById('country-capital');
const countryPopulationEl = document.getElementById('country-population');
const countryCurrencyEl = document.getElementById('country-currency');
const countryLanguageEl = document.getElementById('country-language');
const weatherIconEl = document.getElementById('weather-icon');
const weatherTempEl = document.getElementById('weather-temp');
const weatherDescEl = document.getElementById('weather-desc');

// ===== STATE =====
let isLoggedIn = false;
let currentUser = null;
let jwtToken = null;

// ===== INIT APP =====
document.addEventListener('DOMContentLoaded', () => {
    handleCallback();
    restoreSession();
    attachEventListeners();
});

// ===== HANDLE GOOGLE CALLBACK =====
function handleCallback() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    const user = params.get('user');

    if (token && user) {
        localStorage.setItem('jwt_token', token);
        localStorage.setItem('user_data', user);
        history.replaceState({}, document.title, '/'); // remove query params
    }
}

// ===== RESTORE SESSION =====
function restoreSession() {
    const token = localStorage.getItem('jwt_token');
    const user = localStorage.getItem('user_data');

    if (token && user) {
        jwtToken = token;
        currentUser = JSON.parse(user);
        isLoggedIn = true;
        updateUI();
        loadHistory();
    } else {
        updateUI();
    }
}

// ===== UPDATE UI =====
function updateUI() {
    if (isLoggedIn && currentUser) {
        loginPrompt.classList.add('hidden');
        userInfo.classList.remove('hidden');
        loginRequired.classList.add('hidden');
        travelData.classList.remove('hidden');
        userName.textContent = currentUser.name || currentUser.displayName || 'User';
    } else {
        loginPrompt.classList.remove('hidden');
        userInfo.classList.add('hidden');
        loginRequired.classList.remove('hidden');
        travelData.classList.add('hidden');
    }
}

// ===== ATTACH EVENT LISTENERS =====
function attachEventListeners() {
    loginBtn.addEventListener('click', () => {
        window.location.href = `${BACKEND_URL}/auth/google`;
    });

    googleLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.href = `${BACKEND_URL}/auth/google`;
    });

    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('jwt_token');
        localStorage.removeItem('user_data');
        isLoggedIn = false;
        currentUser = null;
        jwtToken = null;
        updateUI();
    });

    searchBtn.addEventListener('click', searchCountry);
    countrySearch.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') searchCountry();
    });
}

// ===== SEARCH COUNTRY =====
async function searchCountry() {
    const countryCode = countrySearch.value.trim();
    if (!countryCode) return;

    if (!isLoggedIn || !jwtToken) {
        loginRequired.classList.remove('hidden');
        return;
    }

    try {
        const resp = await fetch(`${API_BASE}/api/travel-data`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ countryCode, userId: currentUser.id })
        });

        if (!resp.ok) throw new Error('Failed to fetch data');
        const data = await resp.json();
        displayCountryData(data);
        loadHistory();
    } catch (err) {
        console.error(err);
        alert('Error fetching travel data');
    }
}

// ===== DISPLAY COUNTRY DATA =====
function displayCountryData(data) {
    countryNameEl.textContent = data.country;
    safetyBadgeEl.textContent = `Safety: ${data.safetyScore}/5`;

    if (data.safetyScore >= 4) safetyBadgeEl.className = 'safety-score score-high';
    else if (data.safetyScore >= 3) safetyBadgeEl.className = 'safety-score score-medium';
    else safetyBadgeEl.className = 'safety-score score-low';

    countryCapitalEl.textContent = data.countryInfo.capital;
    countryPopulationEl.textContent = data.countryInfo.population.toLocaleString();
    countryCurrencyEl.textContent = data.countryInfo.currency;
    countryLanguageEl.textContent = data.countryInfo.language;

    weatherTempEl.textContent = `${Math.round(data.weather.main.temp)}°C`;
    weatherDescEl.textContent = data.weather.weather[0].description;
    weatherIconEl.className = `fas ${getWeatherIcon(data.weather.weather[0].icon)}`;
}

// ===== WEATHER ICONS =====
function getWeatherIcon(iconCode) {
    if (iconCode.includes('01')) return 'fa-sun';
    if (iconCode.includes('02')) return 'fa-cloud-sun';
    if (iconCode.includes('03') || iconCode.includes('04')) return 'fa-cloud';
    if (iconCode.includes('09') || iconCode.includes('10')) return 'fa-cloud-rain';
    if (iconCode.includes('11')) return 'fa-bolt';
    if (iconCode.includes('13')) return 'fa-snowflake';
    if (iconCode.includes('50')) return 'fa-smog';
    return 'fa-cloud';
}

// ===== LOAD HISTORY =====
async function loadHistory() {
    if (!jwtToken) return;

    try {
        const resp = await fetch(`${API_BASE}/api/travel-history`, {
            headers: { 'Authorization': `Bearer ${jwtToken}` }
        });

        if (!resp.ok) throw new Error('Failed to load history');
        const history = await resp.json();
        renderHistory(history);
    } catch (err) {
        console.error(err);
    }
}

// ===== RENDER HISTORY =====
function renderHistory(history) {
    historyList.innerHTML = '';

    if (!history.length) {
        historyList.innerHTML = '<li class="history-item">No recent searches</li>';
        return;
    }

    history.forEach(item => {
        const li = document.createElement('li');
        li.className = 'history-item';
        li.innerHTML = `
            <div><strong>${item.country}</strong> (${item.countryCode})</div>
            <div>${new Date(item.timestamp).toISOString().split('T')[0]}</div>
        `;
        historyList.appendChild(li);
    });
}
