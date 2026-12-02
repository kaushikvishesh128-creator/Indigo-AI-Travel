const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(cors());

// Serve static frontend files
app.use(express.static(__dirname));

const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
    console.error("ERROR: GEMINI_API_KEY is missing in .env file!");
} else {
    console.log("GEMINI_API_KEY loaded successfully!");
}

// Function to fetch destination landmark photo via Wikipedia
async function getDestinationImage(destination) {
    try {
        const cleanName = destination.trim().split(',')[0];
        const formattedName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase();

        // Direct summary
        const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(formattedName)}?redirect=true`;
        const response = await fetch(wikiUrl, {
            headers: { 'User-Agent': 'IndiGoTravelPlanner/3.0 (support@indigotravel.com)' }
        });

        if (response.ok) {
            const data = await response.json();
            if (data.originalimage && data.originalimage.source) {
                return data.originalimage.source;
            }
            if (data.thumbnail && data.thumbnail.source) {
                return data.thumbnail.source;
            }
        }

        // Search API fallback
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanName + ' tourism landmark')}&gsrlimit=1&prop=pageimages&pithumbsize=1200&format=json&origin=*`;
        const sResponse = await fetch(searchUrl);
        if (sResponse.ok) {
            const sData = await sResponse.json();
            const pages = sData.query?.pages;
            if (pages) {
                const firstPage = Object.values(pages)[0];
                if (firstPage?.thumbnail?.source) {
                    return firstPage.thumbnail.source;
                }
            }
        }
    } catch (err) {
        console.warn("Image fetch fallback:", err.message);
    }

    return `https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=1200&q=80`;
}

// Specialized prompt builder with dynamic group count & headcount calculation
function buildSpecializedPrompt(feature, destination, days, budgetLevel, travelGroup, groupSize, langInstruction) {
    const budgetInstruction = `
    MANDATORY FINANCIAL CALCULATION RULES:
    You MUST strictly calculate the budget considering:
    - Number of Travelers: ${groupSize} people (${travelGroup})
    - Duration: ${days} Days
    - Budget Tier: ${budgetLevel}
    
    At the very end of your response, you MUST provide a dedicated section:
    "### 💰 Total Estimated Trip Cost Breakdown"
    
    Present this clean Markdown Table with realistic estimated costs in ₹ (INR):
    | Expense Category | Cost Per Person (for ${days} Days) | Total Cost (for ${groupSize} Travelers) |
    | :--- | :--- | :--- |
    | Accommodation / Hotel | ₹... | ₹... |
    | Food, Street Eats & Dining | ₹... | ₹... |
    | Local Travel & Sightseeing Passes | ₹... | ₹... |
    | Shopping, Activities & Emergency Buffer | ₹... | ₹... |
    | **GRAND TOTAL ESTIMATED COST** | **₹... per person** | **₹... (Total for ${groupSize} people)** |
    
    Provide 3 practical tips to optimize this budget for ${travelGroup}.
    `;

    const context = `
    Destination: ${destination}
    Duration: ${days} Days
    Budget Tier: ${budgetLevel}
    Traveling Category: ${travelGroup}
    Total Headcount: ${groupSize} Travelers
    Language Instruction: ${langInstruction}
    `;

    switch (feature) {
        case 'Shopping Guide & Local Markets':
            return `You are a shopping expert for ${destination}.
            ${context}
            Task: Provide a dedicated shopping guide:
            - Famous bazaars, traditional markets, and shopping streets.
            - Must-buy local souvenirs, handicrafts, fabrics, tea/spices, or regional goods.
            - Bargaining strategies, fair price benchmarks, and shop timings.
            ${budgetInstruction}`;

        case 'Local Transport & Commute Guide':
            return `You are a public transit expert for ${destination}.
            ${context}
            Task: Provide a commute and transit guide tailored for ${groupSize} people:
            - Airport / Railway station transfer options and rates.
            - Best transport mode for a group of ${groupSize} (e.g., shared cabs, self-drive rental cars/scooters, metro, or auto-rickshaws).
            - Average daily commute costs for ${groupSize} travelers.
            ${budgetInstruction}`;

        case 'Weather, Best Time to Visit & Packing List':
            return `You are a weather and packing specialist for ${destination}.
            ${context}
            Task: Provide seasonal and climate advice for ${destination}:
            - Current season weather and temperatures (°C).
            - Best months to visit and months to avoid.
            - Comprehensive clothing and accessories packing checklist for ${days} days tailored for ${travelGroup}.
            ${budgetInstruction}`;

        case 'Hotel & Accommodation Options (Budget & Luxury)':
            return `You are an accommodation specialist for ${destination}.
            ${context}
            Task: Provide stay recommendations for ${groupSize} travelers (${travelGroup}) on a ${budgetLevel} budget:
            - Best neighborhoods to stay in.
            - Room allocation advice (how many rooms/beds are optimal for ${groupSize} people).
            - Budget hostels/guesthouses, 3-star comfortable hotels, and luxury resorts.
            ${budgetInstruction}`;

        case 'Famous Local Food & Street Cuisine Guide':
            return `You are a culinary expert for ${destination}.
            ${context}
            Task: Provide a gastronomy guide:
            - 8 to 10 must-try authentic regional dishes and drinks.
            - Legendary eateries, cafes, and street food corners suitable for ${groupSize} people.
            - Average cost per meal for ${groupSize} people.
            ${budgetInstruction}`;

        case 'Hidden Gems & Offbeat Places':
            return `You are an offbeat travel guide for ${destination}.
            ${context}
            Task: Recommend 5 to 7 lesser-known, non-commercial secret places:
            - Quiet viewpoints, pristine beaches, or untouched heritage spots.
            - Safe navigation routes for ${travelGroup}.
            ${budgetInstruction}`;

        case 'Estimated Budget Breakdown & Expenses':
            return `You are a travel finance consultant.
            ${context}
            Task: Provide an in-depth financial analysis and breakdown for ${groupSize} travelers spending ${days} days in ${destination} under ${budgetLevel} tier.
            ${budgetInstruction}`;

        default:
            // Complete 13-in-1 Master Travel Plan
            return `You are an elite travel planner for IndiGo AI Travel.
            ${context}
            Task: Create a comprehensive Master Travel Plan for ${destination} for ${groupSize} travelers (${travelGroup}) for ${days} Days on a ${budgetLevel} budget.
            Cover:
            1. Highlights & Overview
            2. Day-by-Day Itinerary (${days} Days)
            3. Hotels & Room Recommendations for ${groupSize} people
            4. Local Transport Guide
            5. Famous Local Cuisine & Dining Spots
            6. Hidden Gems & Offbeat Spots
            7. Shopping Guide & Markets
            8. Safety Precautions & Cultural Etiquette
            9. Weather & Packing Checklist
            10. Photography Spots
            11. Emergency Helplines
            ${budgetInstruction}`;
    }
}

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/api/generate-travel-plan', async (req, res) => {
    try {
        const { destination, days, budgetLevel, travelGroup, groupSize, feature, language } = req.body;

        if (!destination) {
            return res.status(400).json({ 
                success: false, 
                error: "Please provide a destination name!" 
            });
        }

        const selectedLanguage = language && language.trim() !== '' ? language : 'English';
        const langInstruction = `Please write the response strictly in ${selectedLanguage}. Use structured Markdown headings, bullet points, and tables.`;

        // 1. Fetch real landmark photo
        const imageUrl = await getDestinationImage(destination);

        // 2. Build customized prompt with headcount
        const promptText = buildSpecializedPrompt(
            feature || 'Complete 13-in-1 Master Travel Plan',
            destination,
            days || 3,
            budgetLevel || 'Moderate',
            travelGroup || 'Family',
            groupSize || '4',
            langInstruction
        );

        // 3. Call Gemini 3.8 Flash model
        const modelsToTry = [
  'gemini-1.5-flash',
  'gemini-3.8-flash',
  'gemini-2.0-flash'
];

let data = null;
let lastErrorMessage = 'All models are currently busy.';

for (const modelName of modelsToTry) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }]
      })
    }
  );

  const currentData = await response.json();

  if (!currentData.error) {
    data = currentData;
    break;
  }

  lastErrorMessage = currentData.error.message || lastErrorMessage;
  console.warn(`Model ${modelName} failed:`, lastErrorMessage);
}

if (!data) {
  console.error('Google API Error:', lastErrorMessage);
  return res.status(500).json({
    success: false,
    error: `Google API Error: ${lastErrorMessage}`
  });
}

        const travelPlan = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!travelPlan) {
            return res.status(500).json({ 
                success: false, 
                error: "Received empty response from Gemini AI." 
            });
        }

        res.json({
            success: true,
            travelPlan: travelPlan,
            imageUrl: imageUrl
        });

    } catch (error) {
        console.error('Server Error:', error);
        res.status(500).json({ 
            success: false, 
            error: 'Server connection failed: ' + (error.message || error) 
        });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
