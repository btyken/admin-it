/* Where the Admin-It backend lives.
   The Apps Script web app URL (ends in /exec) = Google Sheets backend.
   For the local demo with sample data instead, run in the browser console:
   localStorage.setItem('adminit.api', 'local') and reload. */
const API_URL = localStorage.getItem('adminit.api') ||
  'https://script.google.com/macros/s/AKfycbzmkgF3pbVSRWY_I6mAPpTUdoF99iPxQeNRUcQjQkfmaC1lKpSlk9pEi9QH3ZHc7Gd2vQ/exec';
