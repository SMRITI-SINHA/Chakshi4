import React, { useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { chatAPI } from '../services/api';

export default function TestingPage() {
  const [testQuery, setTestQuery] = useState('');
  const [testResults, setTestResults] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const navigate = useNavigate();

  const runTest = async () => {
    if (!testQuery.trim()) return;

    setIsRunning(true);
    try {
      const response = await chatAPI.query({ content: testQuery });
      setTestResults(response.data);
    } catch (error) {
      console.error('Test failed:', error);
    } finally {
      setIsRunning(false);
    }
  };

  const testCases = [
    'Summarize Section 138 NI Act',
    'What is limitation period for civil suit?',
    'Draft a notice under Consumer Protection Act',
    'Compare IBC 2016 vs Companies Act',
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Chatbot Testing Interface</h1>
          <button onClick={() => navigate('/')} className="text-blue-600 hover:underline">
            ← Back to Chat
          </button>
        </div>
      </header>

      <div className="p-6 max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl p-6 shadow-sm">
              <h3 className="text-lg font-semibold mb-4">Test Query</h3>
              <textarea
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="Enter your legal query..."
                className="w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={4}
              />
              <div className="mt-4 flex gap-3">
                <button
                  onClick={runTest}
                  disabled={!testQuery || isRunning}
                  className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-slate-300"
                >
                  <Play className="w-4 h-4" />
                  {isRunning ? 'Running...' : 'Run Test'}
                </button>
                <button
                  onClick={() => {
                    setTestQuery('');
                    setTestResults(null);
                  }}
                  className="flex items-center gap-2 px-6 py-3 border rounded-lg hover:bg-slate-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  Clear
                </button>
              </div>
            </div>

            {testResults && (
              <div className="bg-white rounded-xl p-6 shadow-sm">
                <h3 className="text-lg font-semibold mb-4">Test Results</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                  <MetricCard label="Model" value={testResults.model} color="blue" />
                  <MetricCard label="Cost" value={`₹${testResults.cost?.toFixed(2)}`} color="green" />
                  <MetricCard
                    label="Confidence"
                    value={`${(testResults.confidence * 100).toFixed(0)}%`}
                    color="purple"
                  />
                  <MetricCard label="Citations" value={testResults.citations?.length || 0} color="amber" />
                </div>
                <div className="bg-slate-50 rounded-lg p-4">
                  <h4 className="text-sm font-medium mb-2">Response</h4>
                  <p className="text-sm text-slate-700">{testResults.response?.substring(0, 300)}...</p>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm h-fit">
            <h3 className="text-lg font-semibold mb-4">Quick Tests</h3>
            <div className="space-y-2">
              {testCases.map((test, idx) => (
                <button
                  key={idx}
                  onClick={() => setTestQuery(test)}
                  className="w-full text-left px-4 py-3 bg-slate-50 hover:bg-slate-100 border rounded-lg text-sm"
                >
                  {test}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, color }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-700',
    green: 'bg-green-50 text-green-700',
    purple: 'bg-purple-50 text-purple-700',
    amber: 'bg-amber-50 text-amber-700',
  };

  return (
    <div className={`${colors[color]} rounded-lg p-4`}>
      <p className="text-xs font-medium mb-1">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}
