const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const axios = require("axios");
const path = require("path");
const session = require("express-session");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const jwt = require("jsonwebtoken");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
const allowedOrigins = [
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  process.env.CLIENT_URL
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("CORS Not Allowed"));
    }
  },
  credentials: true
}));

app.use(express.json());

app.use(
  session({
    secret: process.env.JWT_SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
  })
);

app.use(passport.initialize());
app.use(passport.session());


// MongoDB Connection with improved error handling
mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => {
  console.log("✅ Connected to MongoDB Atlas!");
  
  // Check if the connection is successful
  const db = mongoose.connection;
  db.on("error", console.error.bind(console, "MongoDB connection error:"));
  db.once("open", () => {
    console.log("✅ MongoDB connection is open");
  });
})
.catch((err) => {
  console.error("❌ MongoDB connection error:", err.message);
  process.exit(1); // Exit process with failure
});

// User Schema
const userSchema = new mongoose.Schema({
  googleId: String,
  displayName: String,
  email: String,
  avatar: String,
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model("User", userSchema);

// Travel Schema
const travelSchema = new mongoose.Schema({
  country: String,
  countryCode: String,
  safetyScore: Number,
  advisory: String,
  weatherData: Object,
  countryData: Object,
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  timestamp: { type: Date, default: Date.now },
});
const TravelRecord = mongoose.model("TravelRecord", travelSchema);

// Passport Google OAuth
passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL || "/auth/google/callback",
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        let user = await User.findOne({ googleId: profile.id });
        
        if (user) {
          return done(null, user);
        } else {
          user = await User.create({
            googleId: profile.id,
            displayName: profile.displayName,
            email: profile.emails[0].value,
            avatar: profile.photos[0].value
          });
          return done(null, user);
        }
      } catch (err) {
        return done(err, null);
      }
    }
  )
);

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id);
    done(null, user);
  } catch (err) {
    done(err, null);
  }
});

// API Key Middleware
const apiKeyAuth = (req, res, next) => {
  const apiKey = req.header("X-API-Key");
  if (!apiKey || apiKey !== process.env.APP_API_KEY) {
    return res.status(401).json({ error: "Unauthorized: Invalid API Key" });
  }
  next();
};

// JWT Authentication Middleware
const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      if (err) {
        return res.sendStatus(403);
      }
      
      req.user = user;
      next();
    });
  } else {
    res.sendStatus(401);
  }
};

// Fetch external data functions
async function fetchCountryData(code) {
  try {
    const response = await axios.get(`https://restcountries.com/v3.1/alpha/${code}`);
    return response.data[0];
  } catch (error) {
    console.error("Error fetching country data:", error.message);
    throw new Error("Failed to fetch country data");
  }
}

async function fetchSafetyData(code) {
  try {
    // Using a mock safety API
    return { 
      score: Math.floor(Math.random() * 5) + 1, 
      message: "Check travel advisory for details." 
    };
  } catch (error) {
    console.error("Error fetching safety data:", error.message);
    return { 
      score: Math.floor(Math.random() * 5) + 1, 
      message: "Check travel advisory for details." 
    };
  }
}

async function fetchWeatherData(code, key) {
  try {
    const countryData = await fetchCountryData(code);
    const capital = countryData.capital ? countryData.capital[0] : null;
    if (!capital) throw new Error("Capital not found");
    
    const response = await axios.get(
      `https://api.openweathermap.org/data/2.5/weather?q=${capital}&appid=${key}&units=metric`
    );
    return response.data;
  } catch (error) {
    console.error("Error fetching weather data:", error.message);
    throw new Error("Failed to fetch weather data");
  }
}

// API Routes

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ 
    status: "OK", 
    message: "Global Travel Companion API is running!",
    database: mongoose.connection.readyState === 1 ? "Connected" : "Disconnected"
  });
});

// Travel data endpoint
app.post("/api/travel-data", apiKeyAuth, async (req, res) => {
  try {
    const { countryCode, userId } = req.body;
    if (!countryCode) return res.status(400).json({ error: "Country code required" });

    const [countryData, safetyData, weatherData] = await Promise.all([
      fetchCountryData(countryCode),
      fetchSafetyData(countryCode),
      fetchWeatherData(countryCode, process.env.OPENWEATHER_API_KEY),
    ]);

    const combinedData = {
      country: countryData.name.common,
      countryCode,
      safetyScore: safetyData.score,
      advisory: safetyData.message,
      weather: weatherData,
      countryInfo: {
        capital: countryData.capital ? countryData.capital[0] : "Unknown",
        population: countryData.population,
        currency: countryData.currencies ? Object.keys(countryData.currencies)[0] : "Unknown",
        language: countryData.languages ? Object.values(countryData.languages)[0] : "Unknown",
        region: countryData.region,
        subregion: countryData.subregion,
        flag: countryData.flags.png,
      },
    };

    // Save to database if user is authenticated
    if (userId && userId !== "anonymous") {
      try {
        const record = new TravelRecord({
          country: countryData.name.common,
          countryCode,
          safetyScore: safetyData.score,
          advisory: safetyData.message,
          weatherData,
          countryData,
          userId
        });
        await record.save();
        console.log("✅ Travel record saved to MongoDB");
      } catch (err) {
        console.error("❌ Error saving travel record:", err.message);
      }
    }

    res.json(combinedData);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch data", details: err.message });
  }
});

// Get user's travel history
app.get("/api/travel-history", authenticateJWT, async (req, res) => {
  try {
    const userId = req.user.id;
    const history = await TravelRecord.find({ userId })
      .sort({ timestamp: -1 })
      .limit(10);
    
    res.json(history);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch travel history" });
  }
});

// Google Auth Routes
app.get("/auth/google", passport.authenticate("google", { scope: ["profile", "email"] }));

app.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: `${process.env.CLIENT_URL}/login` }),
  (req, res) => {
    // Create JWT token
    const token = jwt.sign(
      { id: req.user._id, email: req.user.email }, 
      process.env.JWT_SECRET, 
      { expiresIn: '24h' }
    );
    
    // Redirect to client with token
    res.redirect(`${process.env.CLIENT_URL}?token=${token}&user=${encodeURIComponent(JSON.stringify({
      id: req.user._id,
      displayName: req.user.displayName,
      email: req.user.email,
      avatar: req.user.avatar
    }))}`);
  }
);

// Logout route
app.get("/logout", (req, res) => {
  req.logout(() => {
    res.redirect(process.env.CLIENT_URL);
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "Something went wrong!" });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Endpoint not found" });
});

app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));