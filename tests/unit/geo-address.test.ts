import { parseAddressString, formatStructuredAddress, StructuredAddress, DIVISIONS, DISTRICTS } from "../../src/lib/geo-data";

export function runGeoAddressTests(): boolean {
  console.log("▶ Running Unit Tests: Address Parser & Formatter...");

  // Test 1: JSON address parsing
  const jsonInput = JSON.stringify({
    country: "Bangladesh",
    division: "Dhaka",
    district: "Gazipur",
    upazila: "Tongi",
    postOffice: "1711",
    villageRoad: "House 12, Road 4",
  });
  const parsed1 = parseAddressString(jsonInput);
  if (parsed1.division !== "Dhaka" || parsed1.district !== "Gazipur" || parsed1.upazila !== "Tongi") {
    throw new Error(`JSON parsing failed: ${JSON.stringify(parsed1)}`);
  }

  // Test 2: Formatted string parsing
  const formatted = "House 12, Road 4, Post Office: 1711, Upazila: Tongi, District: Gazipur, Division: Dhaka, Bangladesh";
  const parsed2 = parseAddressString(formatted);
  if (parsed2.division !== "Dhaka" || parsed2.district !== "Gazipur" || parsed2.upazila !== "Tongi") {
    throw new Error(`Formatted string parsing failed: ${JSON.stringify(parsed2)}`);
  }
  if (parsed2.villageRoad?.includes("Division") || parsed2.villageRoad?.includes("District")) {
    throw new Error(`VillageRoad contains metadata labels: ${parsed2.villageRoad}`);
  }

  // Test 3: Switching divisions & districts without prefix contamination
  const formattedNoakhali = "Road 5, Post Office: 3800, Upazila: Begumganj, District: Noakhali, Division: Chattogram, Bangladesh";
  const parsedNoakhali = parseAddressString(formattedNoakhali);
  if (parsedNoakhali.district !== "Noakhali" || parsedNoakhali.division !== "Chattogram" || parsedNoakhali.upazila !== "Begumganj") {
    throw new Error(`Noakhali parsing failed: ${JSON.stringify(parsedNoakhali)}`);
  }

  // Test 4: Re-formatting after modification
  const updatedAddr: StructuredAddress = {
    ...parsedNoakhali,
    division: "Rajshahi",
    district: "Bogura",
    upazila: "Bogura Sadar",
  };
  const reFormatted = formatStructuredAddress(updatedAddr);
  if (reFormatted.includes("Chattogram") || reFormatted.includes("Noakhali")) {
    throw new Error(`Re-formatted string contains stale data: ${reFormatted}`);
  }
  const parsedRajshahi = parseAddressString(reFormatted);
  if (parsedRajshahi.division !== "Rajshahi" || parsedRajshahi.district !== "Bogura" || parsedRajshahi.upazila !== "Bogura Sadar") {
    throw new Error(`Rajshahi re-parsing failed: ${JSON.stringify(parsedRajshahi)}`);
  }

  // Test 5: Verify all 8 divisions and 64 districts exist
  if (DIVISIONS.length !== 8) {
    throw new Error(`Expected 8 divisions, found ${DIVISIONS.length}`);
  }
  if (DISTRICTS.length !== 64) {
    throw new Error(`Expected 64 districts, found ${DISTRICTS.length}`);
  }

  // Test 6: Sadar upazilas with parentheses (e.g. Noakhali Sadar (Sudharam)) must parse cleanly
  const parsedSadar = parseAddressString("Basurhat, Noakhali Sadar (Sudharam), Noakhali, Chattogram");
  if (parsedSadar.district !== "Noakhali" || parsedSadar.upazila !== "Noakhali Sadar (Sudharam)") {
    throw new Error(`Noakhali Sadar (Sudharam) parsing failed: ${JSON.stringify(parsedSadar)}`);
  }

  // Test 7: Word boundary check on country names ("Indiana" must not match "India")
  const parsedIndiana = parseAddressString("Bloomington, Indiana, United States");
  if (parsedIndiana.country === "India") {
    throw new Error(`Country word-boundary check failed: ${JSON.stringify(parsedIndiana)}`);
  }

  console.log("✔ All Address Parser & Formatter unit tests passed successfully!");
  return true;
}

runGeoAddressTests();

